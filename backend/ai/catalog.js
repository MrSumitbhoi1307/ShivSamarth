// ======================================================
// PRODUCT CATALOG (read from MongoDB - never invented)
// - cached for a short time (CATALOG_TTL)
// - fuzzy product search (spelling mistakes, Marathi/Hindi)
// ======================================================

const Product = require("../models/Product");
const { CATALOG_TTL } = require("./config");
const {
  tokenize,
  bestWordScore,
  expandWord,
  stripMarathiSuffix,
} = require("./text");

let cache = { at: 0, products: null, version: 0 };

// ------------------------------------------------------
// Load all ACTIVE products (lean objects)
// ------------------------------------------------------

const getCatalog = async () => {
  if (cache.products && Date.now() - cache.at < CATALOG_TTL) {
    return cache.products;
  }

  const docs = await Product.find({ isActive: true })
    .populate("category", "name")
    .lean();

  cache = {
    at: Date.now(),
    version: cache.version + 1,
    products: docs.map((p) => ({
      ...p,
      _nameTokens: tokenize(p.name),
      _categoryTokens: tokenize(p.category?.name || ""),
      _descTokens: tokenize(p.description || ""),
    })),
  };

  return cache.products;
};

const getCatalogVersion = () => cache.version;
const clearCatalogCache = () => {
  cache = { at: 0, products: null, version: cache.version };
};

// ------------------------------------------------------
// Product shape sent to the AI / frontend
// ------------------------------------------------------

const toView = (p) => {
  const mrp = Number(p.actualPrice) || 0;
  const price = Number(p.offerPrice) || 0;

  return {
    id: String(p._id),
    name: p.name,
    price,
    mrp,
    discountPercent:
      mrp > 0 && price < mrp ? Math.round(((mrp - price) / mrp) * 100) : 0,
    unit: p.unit,
    category: p.category?.name || "",
    inStock: (p.stockQuantity || 0) > 0,
    stockQuantity: p.stockQuantity || 0,
    image: Array.isArray(p.images) && p.images.length ? p.images[0] : "",
  };
};

// ------------------------------------------------------
// Score one product for a list of keywords
// each keyword may have synonyms; best variant is used
// ------------------------------------------------------

const scoreProduct = (product, keywords) => {
  if (keywords.length === 0) return 1;

  let total = 0;
  let matched = 0;

  for (const keyword of keywords) {
    const variants = new Set(tokenize(keyword));

    for (const v of [...variants]) {
      for (const syn of expandWord(v)) variants.add(syn);
      const stripped = stripMarathiSuffix(v);
      if (stripped && stripped !== v) variants.add(stripped);
    }

    let best = 0;

    for (const variant of variants) {
      const nameScore = bestWordScore(variant, product._nameTokens);
      const categoryScore = bestWordScore(variant, product._categoryTokens) * 0.8;
      const descScore = bestWordScore(variant, product._descTokens) * 0.45;

      best = Math.max(best, nameScore, categoryScore, descScore);
    }

    if (best >= 0.45) matched += 1;
    total += best;
  }

  // every keyword must match something
  if (matched < keywords.length) return 0;

  return total / keywords.length;
};

// ------------------------------------------------------
// MAIN SEARCH
// ------------------------------------------------------

/**
 * @param {object} filters { keywords, maxPrice, minPrice, sort, inStockOnly, category }
 * @param {object} options { limit }
 */
const searchProducts = async (filters = {}, { limit = 8 } = {}) => {
  const {
    keywords = [],
    maxPrice = null,
    minPrice = null,
    sort = null,
    inStockOnly = false,
    category = "",
  } = filters;

  const catalog = await getCatalog();
  const categoryTokens = category ? tokenize(category) : [];

  const ranked = [];

  for (const product of catalog) {
    const price = Number(product.offerPrice);

    if (maxPrice !== null && price > maxPrice) continue;
    if (minPrice !== null && price < minPrice) continue;
    if (inStockOnly && !(product.stockQuantity > 0)) continue;

    if (
      categoryTokens.length &&
      !categoryTokens.some((t) => bestWordScore(t, product._categoryTokens) >= 0.7)
    ) {
      continue;
    }

    const score = scoreProduct(product, keywords);
    if (score <= 0) continue;

    ranked.push({ product, score });
  }

  ranked.sort((a, b) => {
    // in-stock products first
    const stockDiff =
      Number(b.product.stockQuantity > 0) - Number(a.product.stockQuantity > 0);
    if (stockDiff !== 0) return stockDiff;

    if (sort === "low-to-high") return a.product.offerPrice - b.product.offerPrice;
    if (sort === "high-to-low") return b.product.offerPrice - a.product.offerPrice;

    if (b.score !== a.score) return b.score - a.score;

    // tie-break: bigger discount first
    const da = (a.product.actualPrice || 0) - (a.product.offerPrice || 0);
    const db = (b.product.actualPrice || 0) - (b.product.offerPrice || 0);
    return db - da;
  });

  return ranked.slice(0, limit).map((r) => toView(r.product));
};

// find one product by id inside the cached catalogue
const getProductById = async (id) => {
  const catalog = await getCatalog();
  return catalog.find((p) => String(p._id) === String(id)) || null;
};

module.exports = {
  getCatalog,
  getCatalogVersion,
  clearCatalogCache,
  toView,
  scoreProduct,
  searchProducts,
  getProductById,
};
