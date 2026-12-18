// ======================================================
// AI RECOMMENDATIONS
//  1. similar products        -> content based (TF-IDF + price + category)
//  2. frequently bought       -> association rules (confidence / lift)
//  3. for you / buy again     -> user history + wishlist affinity
//  4. popular                 -> cold start
// ======================================================

const Order = require("../models/Order");
const Wishlist = require("../models/Wishlist");
const { getCatalog, getCatalogVersion, toView, getProductById } = require("./catalog");
const TTLCache = require("./cache");
const { tokenize } = require("./text");

const cache = new TTLCache(200);

// ------------------------------------------------------
// TF-IDF vectors for the whole catalogue (cached per version)
// ------------------------------------------------------

let tfidfState = { version: -1, vectors: new Map() };

const buildTfidf = (catalog) => {
  const docs = catalog.map((p) => ({
    id: String(p._id),
    // name is repeated so it weighs more than the description
    tokens: [
      ...p._nameTokens,
      ...p._nameTokens,
      ...p._categoryTokens,
      ...p._descTokens,
    ].filter((t) => t.length > 2),
  }));

  const df = new Map();
  for (const doc of docs) {
    for (const t of new Set(doc.tokens)) df.set(t, (df.get(t) || 0) + 1);
  }

  const n = docs.length || 1;
  const vectors = new Map();

  for (const doc of docs) {
    const tf = new Map();
    for (const t of doc.tokens) tf.set(t, (tf.get(t) || 0) + 1);

    const vec = new Map();
    let norm = 0;

    for (const [t, count] of tf) {
      const weight = (count / doc.tokens.length) * Math.log(1 + n / df.get(t));
      vec.set(t, weight);
      norm += weight * weight;
    }

    vectors.set(doc.id, { vec, norm: Math.sqrt(norm) || 1 });
  }

  return vectors;
};

const cosine = (a, b) => {
  const [small, large] = a.vec.size < b.vec.size ? [a, b] : [b, a];
  let dot = 0;

  for (const [t, w] of small.vec) {
    const other = large.vec.get(t);
    if (other) dot += w * other;
  }

  return dot / (a.norm * b.norm);
};

const ensureTfidf = (catalog) => {
  const version = getCatalogVersion();

  if (tfidfState.version !== version) {
    tfidfState = { version, vectors: buildTfidf(catalog) };
  }

  return tfidfState.vectors;
};

// ------------------------------------------------------
// 1. SIMILAR PRODUCTS
// ------------------------------------------------------

const getSimilarProducts = async (productId, limit = 6) => {
  const catalog = await getCatalog();
  const target = catalog.find((p) => String(p._id) === String(productId));

  if (!target) return [];

  const vectors = ensureTfidf(catalog);
  const targetVec = vectors.get(String(target._id));
  const targetCat = String(target.category?._id || target.category);

  return catalog
    .filter((p) => String(p._id) !== String(target._id))
    .map((p) => {
      const textSim = cosine(targetVec, vectors.get(String(p._id)));
      const sameCategory =
        String(p.category?._id || p.category) === targetCat ? 1 : 0;
      const a = Number(target.offerPrice) || 1;
      const b = Number(p.offerPrice) || 1;
      const priceCloseness = 1 - Math.abs(a - b) / Math.max(a, b);

      const score =
        0.5 * textSim +
        0.3 * sameCategory +
        0.2 * priceCloseness +
        (p.stockQuantity > 0 ? 0.05 : -0.5);

      return { p, score };
    })
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map(({ p, score }) => ({
      ...toView(p),
      reason: "Similar product",
      score: Math.round(score * 100) / 100,
    }));
};

// ------------------------------------------------------
// 2. FREQUENTLY BOUGHT TOGETHER  (association rules)
//    confidence(A->B) = orders(A and B) / orders(A)
//    lift(A->B)       = confidence / (orders(B) / total orders)
// ------------------------------------------------------

/**
 * Pure function so it can be unit tested.
 * @param {Array<string[]>} baskets  product-id lists, one per order
 * @param {string} targetId
 */
const computeAssociations = (baskets, targetId) => {
  const total = baskets.length;
  const productCount = new Map();
  const coCount = new Map();
  let targetOrders = 0;

  for (const basket of baskets) {
    const unique = [...new Set(basket)];

    for (const id of unique) {
      productCount.set(id, (productCount.get(id) || 0) + 1);
    }

    if (unique.includes(targetId)) {
      targetOrders += 1;
      for (const id of unique) {
        if (id !== targetId) coCount.set(id, (coCount.get(id) || 0) + 1);
      }
    }
  }

  const rules = [];

  for (const [id, co] of coCount) {
    const confidence = co / targetOrders;
    const lift = confidence / ((productCount.get(id) || 1) / total);

    rules.push({
      id,
      together: co,
      confidence: Math.round(confidence * 100) / 100,
      lift: Math.round(lift * 100) / 100,
    });
  }

  rules.sort(
    (a, b) => b.together - a.together || b.lift - a.lift || b.confidence - a.confidence
  );

  return { targetOrders, total, rules };
};

const getFrequentlyBought = async (productId, limit = 4) => {
  const key = `fbt:${productId}:${limit}:${getCatalogVersion()}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const catalog = await getCatalog();
  const byId = new Map(catalog.map((p) => [String(p._id), p]));

  // last 3000 non-cancelled orders are enough for a local shop
  const orders = await Order.find({ status: { $ne: "Cancelled" } })
    .select("items.product")
    .sort({ createdAt: -1 })
    .limit(3000)
    .lean();

  const baskets = orders.map((o) => o.items.map((i) => String(i.product)));
  const { rules } = computeAssociations(baskets, String(productId));

  const picked = [];

  for (const rule of rules) {
    const product = byId.get(rule.id);
    if (!product || product.stockQuantity <= 0) continue;

    picked.push({
      ...toView(product),
      reason: `Bought together in ${rule.together} order${rule.together > 1 ? "s" : ""}`,
      confidence: rule.confidence,
      lift: rule.lift,
    });

    if (picked.length === limit) break;
  }

  // cold start: not enough order history -> similar products
  if (picked.length < limit) {
    const similar = await getSimilarProducts(productId, limit * 2);
    const have = new Set(picked.map((p) => p.id));

    for (const s of similar) {
      if (picked.length === limit) break;
      if (!have.has(s.id) && s.inStock) {
        picked.push({ ...s, reason: "You may also like" });
      }
    }
  }

  cache.set(key, picked, 5 * 60 * 1000);
  return picked;
};

// ------------------------------------------------------
// 3. POPULAR (cold start / guests)
// ------------------------------------------------------

const getPopularProducts = async (limit = 8) => {
  const key = `popular:${limit}:${getCatalogVersion()}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const sales = await Order.aggregate([
    { $match: { status: { $ne: "Cancelled" }, createdAt: { $gte: since } } },
    { $unwind: "$items" },
    { $group: { _id: "$items.product", units: { $sum: "$items.quantity" } } },
    { $sort: { units: -1 } },
    { $limit: 50 },
  ]);

  const catalog = await getCatalog();
  const byId = new Map(catalog.map((p) => [String(p._id), p]));
  const result = [];

  for (const row of sales) {
    const p = byId.get(String(row._id));
    if (p && p.stockQuantity > 0) {
      result.push({ ...toView(p), reason: "Popular this month" });
    }
    if (result.length === limit) break;
  }

  // fill with best discounts when there are few orders
  if (result.length < limit) {
    const have = new Set(result.map((r) => r.id));
    const deals = catalog
      .filter((p) => p.stockQuantity > 0 && !have.has(String(p._id)))
      .sort(
        (a, b) =>
          (b.actualPrice - b.offerPrice) / (b.actualPrice || 1) -
          (a.actualPrice - a.offerPrice) / (a.actualPrice || 1)
      );

    for (const p of deals) {
      result.push({ ...toView(p), reason: "Great deal" });
      if (result.length === limit) break;
    }
  }

  cache.set(key, result, 5 * 60 * 1000);
  return result;
};

// ------------------------------------------------------
// 4. FOR YOU  (personalised)
// ------------------------------------------------------

const getForYou = async (userId, limit = 8) => {
  const [orders, wishlist, catalog] = await Promise.all([
    Order.find({ user: userId, status: { $ne: "Cancelled" } })
      .select("items.product items.quantity createdAt")
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
    Wishlist.findOne({ user: userId }).lean(),
    getCatalog(),
  ]);

  const byId = new Map(catalog.map((p) => [String(p._id), p]));

  // ----- what does this customer buy? -----
  const bought = new Map(); // productId -> times bought
  const categoryWeight = new Map(); // categoryId -> weight (recent orders weigh more)

  orders.forEach((order, index) => {
    const recency = 1 / (1 + index * 0.15);

    for (const item of order.items) {
      const id = String(item.product);
      bought.set(id, (bought.get(id) || 0) + 1);

      const product = byId.get(id);
      if (product) {
        const cat = String(product.category?._id || product.category);
        categoryWeight.set(cat, (categoryWeight.get(cat) || 0) + recency);
      }
    }
  });

  for (const id of wishlist?.products || []) {
    const product = byId.get(String(id));
    if (product) {
      const cat = String(product.category?._id || product.category);
      categoryWeight.set(cat, (categoryWeight.get(cat) || 0) + 0.7);
    }
  }

  // new customer -> popular products
  if (bought.size === 0 && categoryWeight.size === 0) {
    return {
      personalised: false,
      buyAgain: [],
      recommended: await getPopularProducts(limit),
    };
  }

  // ----- buy again: most repeated products that are in stock -----
  const buyAgain = [...bought.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, times]) => ({ product: byId.get(id), times }))
    .filter((x) => x.product && x.product.stockQuantity > 0)
    .slice(0, 6)
    .map(({ product, times }) => ({
      ...toView(product),
      reason: times > 1 ? `You bought this ${times} times` : "You bought this before",
    }));

  // ----- recommended: category affinity + discount, not just repeats -----
  const maxWeight = Math.max(...categoryWeight.values(), 1);

  const recommended = catalog
    .filter((p) => p.stockQuantity > 0 && !bought.has(String(p._id)))
    .map((p) => {
      const cat = String(p.category?._id || p.category);
      const affinity = (categoryWeight.get(cat) || 0) / maxWeight;
      const discount =
        p.actualPrice > p.offerPrice
          ? (p.actualPrice - p.offerPrice) / p.actualPrice
          : 0;
      return { p, score: 0.75 * affinity + 0.25 * Math.min(discount * 2, 1) };
    })
    .filter((x) => x.score > 0.1)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ p }) => ({ ...toView(p), reason: "Based on your shopping" }));

  return { personalised: true, buyAgain, recommended };
};

module.exports = {
  getSimilarProducts,
  getFrequentlyBought,
  getPopularProducts,
  getForYou,
  computeAssociations,
  tokenize,
  getProductById,
};
