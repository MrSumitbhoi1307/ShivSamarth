// ======================================================
// AI ADMIN INSIGHTS
//   1. numbers are computed in code (exact, testable)
//   2. the LLM only turns those numbers into advice
//      (it never does arithmetic, so it cannot "invent" sales)
// ======================================================

const Order = require("../models/Order");
const Product = require("../models/Product");
const Review = require("../models/Review");
const llm = require("./llm");
const TTLCache = require("./cache");
const { INSIGHTS_TTL } = require("./config");

const DAY = 24 * 60 * 60 * 1000;
const cache = new TTLCache(5);

const round = (n, d = 0) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

const dayKey = (date) =>
  new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10); // IST

// ------------------------------------------------------
// PURE ANALYSIS (unit tested)
// ------------------------------------------------------

/**
 * @param {object} data { orders, products, lowRated, now }
 *   orders:   [{ createdAt, items:[{product,name,quantity,price}] }]  (non cancelled)
 *   products: [{ _id, name, stockQuantity, offerPrice, createdAt, category:{name} }]
 */
const analyzeSales = ({ orders, products, lowRated = [], now = new Date() }) => {
  const t30 = now.getTime() - 30 * DAY;
  const t60 = now.getTime() - 60 * DAY;

  const byId = new Map(products.map((p) => [String(p._id), p]));
  const perProduct = new Map();

  const totals = {
    revenue30: 0,
    revenuePrev: 0,
    orders30: 0,
    ordersPrev: 0,
  };

  const daily = new Map();
  for (let i = 29; i >= 0; i -= 1) {
    daily.set(dayKey(new Date(now.getTime() - i * DAY)), { revenue: 0, orders: 0 });
  }

  const categoryRevenue = new Map();

  for (const order of orders) {
    const time = new Date(order.createdAt).getTime();
    const inCurrent = time >= t30;
    const inPrevious = time >= t60 && time < t30;

    if (!inCurrent && !inPrevious) continue;

    let orderRevenue = 0;

    for (const item of order.items) {
      const id = String(item.product);
      const line = item.price * item.quantity;
      orderRevenue += line;

      const row =
        perProduct.get(id) ||
        { id, name: item.name, units30: 0, revenue30: 0, unitsPrev: 0 };

      if (inCurrent) {
        row.units30 += item.quantity;
        row.revenue30 += line;

        const cat = byId.get(id)?.category?.name || "Other";
        categoryRevenue.set(cat, (categoryRevenue.get(cat) || 0) + line);
      } else {
        row.unitsPrev += item.quantity;
      }

      perProduct.set(id, row);
    }

    if (inCurrent) {
      totals.revenue30 += orderRevenue;
      totals.orders30 += 1;

      const bucket = daily.get(dayKey(new Date(time)));
      if (bucket) {
        bucket.revenue += orderRevenue;
        bucket.orders += 1;
      }
    } else {
      totals.revenuePrev += orderRevenue;
      totals.ordersPrev += 1;
    }
  }

  const growth = (current, previous) =>
    previous > 0 ? round(((current - previous) / previous) * 100) : null;

  const rows = [...perProduct.values()];

  // ---------- top sellers ----------
  const topSellers = rows
    .filter((r) => r.units30 > 0)
    .sort((a, b) => b.units30 - a.units30)
    .slice(0, 5)
    .map((r) => ({
      id: r.id,
      name: r.name,
      units: r.units30,
      revenue: round(r.revenue30),
      trendPercent: growth(r.units30, r.unitsPrev),
    }));

  // ---------- trending up / down ----------
  const trendingUp = rows
    .filter((r) => r.unitsPrev >= 3 && r.units30 >= r.unitsPrev * 1.5)
    .sort((a, b) => b.units30 - b.unitsPrev - (a.units30 - a.unitsPrev))
    .slice(0, 4)
    .map((r) => ({ id: r.id, name: r.name, units: r.units30, trendPercent: growth(r.units30, r.unitsPrev) }));

  const declining = rows
    .filter((r) => r.unitsPrev >= 5 && r.units30 <= r.unitsPrev * 0.5)
    .sort((a, b) => b.unitsPrev - b.units30 - (a.unitsPrev - a.units30))
    .slice(0, 4)
    .map((r) => ({ id: r.id, name: r.name, units: r.units30, trendPercent: growth(r.units30, r.unitsPrev) }));

  // ---------- reorder (stock vs sales speed) ----------
  const reorder = [];

  for (const row of rows) {
    const product = byId.get(row.id);
    if (!product || product.isActive === false || row.units30 === 0) continue;

    const velocity = row.units30 / 30;
    const stock = product.stockQuantity || 0;
    const daysLeft = stock / velocity;

    if (stock === 0 || daysLeft <= 7) {
      reorder.push({
        id: row.id,
        name: product.name,
        stock,
        soldLast30Days: row.units30,
        daysLeft: round(daysLeft, 1),
        suggestedOrderQty: Math.max(Math.ceil(velocity * 14 - stock), 1),
        urgency: stock === 0 || daysLeft <= 3 ? "high" : "medium",
      });
    }
  }

  reorder.sort((a, b) => a.daysLeft - b.daysLeft);

  // ---------- slow movers / dead stock ----------
  const slowMovers = products
    .filter((p) => {
      const sold = perProduct.get(String(p._id))?.units30 || 0;
      const oldEnough = now.getTime() - new Date(p.createdAt).getTime() > 21 * DAY;
      return p.isActive !== false && p.stockQuantity > 0 && sold === 0 && oldEnough;
    })
    .map((p) => ({
      id: String(p._id),
      name: p.name,
      stock: p.stockQuantity,
      tiedUpValue: round(p.stockQuantity * p.offerPrice),
    }))
    .sort((a, b) => b.tiedUpValue - a.tiedUpValue)
    .slice(0, 8);

  const outOfStock = products.filter(
    (p) => p.isActive !== false && p.stockQuantity === 0
  ).length;

  return {
    period: { days: 30, from: new Date(t30).toISOString(), to: now.toISOString() },
    summary: {
      revenue: round(totals.revenue30),
      revenueChangePercent: growth(totals.revenue30, totals.revenuePrev),
      orders: totals.orders30,
      ordersChangePercent: growth(totals.orders30, totals.ordersPrev),
      averageOrderValue: totals.orders30 ? round(totals.revenue30 / totals.orders30) : 0,
      outOfStockProducts: outOfStock,
      deadStockValue: round(slowMovers.reduce((s, p) => s + p.tiedUpValue, 0)),
    },
    dailySales: [...daily.entries()].map(([date, v]) => ({
      date,
      revenue: round(v.revenue),
      orders: v.orders,
    })),
    topSellers,
    trendingUp,
    declining,
    reorder: reorder.slice(0, 10),
    slowMovers,
    categoryRevenue: [...categoryRevenue.entries()]
      .map(([name, revenue]) => ({ name, revenue: round(revenue) }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8),
    lowRated,
  };
};

// ------------------------------------------------------
// Rule based advice (used when the LLM is not available)
// ------------------------------------------------------

const ruleInsights = (m) => {
  const insights = [];

  if (m.summary.revenueChangePercent !== null) {
    const up = m.summary.revenueChangePercent >= 0;
    insights.push({
      title: up ? "Revenue is growing" : "Revenue is falling",
      detail: `Revenue of the last 30 days is ₹${m.summary.revenue} (${up ? "+" : ""}${m.summary.revenueChangePercent}% vs the previous 30 days).`,
      action: up ? "Keep stock ready for your top sellers." : "Run a coupon or a combo offer on popular items.",
    });
  }

  if (m.reorder.length) {
    const r = m.reorder[0];
    insights.push({
      title: "Restock soon",
      detail: `${r.name} will last about ${r.daysLeft} days at the current sales speed (stock ${r.stock}).`,
      action: `Order about ${r.suggestedOrderQty} units. ${m.reorder.length} product(s) need restocking in total.`,
    });
  }

  if (m.slowMovers.length) {
    insights.push({
      title: "Money stuck in slow products",
      detail: `${m.slowMovers.length} product(s) had no sale in 30 days; ₹${m.summary.deadStockValue} is tied up in stock.`,
      action: "Add a discount or bundle them with fast sellers.",
    });
  }

  if (m.lowRated.length) {
    insights.push({
      title: "Quality warning",
      detail: `${m.lowRated[0].name} has an average rating of ${m.lowRated[0].average}.`,
      action: "Check the quality / supplier and read the reviews.",
    });
  }

  return {
    mode: "rules",
    headline: "Here is what your last 30 days of data says.",
    insights,
    priorities: insights.slice(0, 3).map((i) => i.action),
  };
};

const ADVISOR_SYSTEM = `You are a friendly business advisor for a small Indian grocery shop owner.
You get pre-computed sales metrics as JSON. Never do new calculations and never invent numbers; quote only values present in the JSON.
Write simple English that a shop owner understands. Return ONLY JSON:
{"headline": string (1 sentence),
 "insights": [{"title": string, "detail": string, "action": string}] (3 to 5 items),
 "priorities": string[] (top 3 things to do this week, imperative)}
Cover: sales trend, products to restock (with quantities), slow products and what to do, and any quality warning.`;

const narrate = async (metrics) => {
  if (!llm.isConfigured()) return ruleInsights(metrics);

  const compact = {
    summary: metrics.summary,
    topSellers: metrics.topSellers,
    trendingUp: metrics.trendingUp,
    declining: metrics.declining,
    reorder: metrics.reorder.slice(0, 6),
    slowMovers: metrics.slowMovers.slice(0, 5),
    categoryRevenue: metrics.categoryRevenue,
    lowRated: metrics.lowRated,
  };

  try {
    const data = await llm.generateJSON({
      system: ADVISOR_SYSTEM,
      contents: [{ role: "user", parts: [{ text: JSON.stringify(compact) }] }],
      temperature: 0.3,
      maxOutputTokens: 1500,
      timeoutMs: 20000,
    });

    if (!data || !Array.isArray(data.insights) || data.insights.length === 0) {
      return ruleInsights(metrics);
    }

    const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");

    return {
      mode: "ai",
      headline: str(data.headline, 200),
      insights: data.insights.slice(0, 5).map((i) => ({
        title: str(i.title, 80),
        detail: str(i.detail, 300),
        action: str(i.action, 200),
      })),
      priorities: Array.isArray(data.priorities)
        ? data.priorities.slice(0, 3).map((p) => str(p, 160))
        : [],
    };
  } catch (error) {
    console.warn("Admin insight narration failed:", error.message);
    return ruleInsights(metrics);
  }
};

// ------------------------------------------------------
// Data loading
// ------------------------------------------------------

const getAdminInsights = async ({ refresh = false } = {}) => {
  if (!refresh) {
    const cached = cache.get("insights");
    if (cached) return cached;
  }

  const now = new Date();
  const since = new Date(now.getTime() - 60 * DAY);

  const [orders, products, ratings] = await Promise.all([
    Order.find({ status: { $ne: "Cancelled" }, createdAt: { $gte: since } })
      .select("createdAt items")
      .limit(20000)
      .lean(),
    Product.find({ isActive: true }).populate("category", "name").lean(),
    Review.aggregate([
      { $group: { _id: "$product", average: { $avg: "$rating" }, count: { $sum: 1 } } },
      { $match: { count: { $gte: 2 }, average: { $lt: 3.5 } } },
      { $sort: { average: 1 } },
      { $limit: 5 },
    ]),
  ]);

  const byId = new Map(products.map((p) => [String(p._id), p]));

  const lowRated = ratings
    .filter((r) => byId.has(String(r._id)))
    .map((r) => ({
      id: String(r._id),
      name: byId.get(String(r._id)).name,
      average: round(r.average, 1),
      reviews: r.count,
    }));

  const metrics = analyzeSales({ orders, products, lowRated, now });
  const narrative = await narrate(metrics);

  const result = { generatedAt: now.toISOString(), ...metrics, narrative };

  cache.set("insights", result, INSIGHTS_TTL);
  return result;
};

module.exports = { getAdminInsights, analyzeSales, ruleInsights };
