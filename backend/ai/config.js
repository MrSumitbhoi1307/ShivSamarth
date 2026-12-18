// ======================================================
// AI MODULE CONFIG
// All tunable values live here (override using .env)
// ======================================================

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

module.exports = {
  STORE_NAME: process.env.STORE_NAME || "Shiv Samarth Shop",

  // Must match the delivery rule shown in the cart UI
  FREE_DELIVERY_THRESHOLD: num(process.env.FREE_DELIVERY_THRESHOLD, 500),
  DELIVERY_FEE: num(process.env.DELIVERY_FEE, 40),

  // Chat limits
  MAX_MESSAGE_CHARS: 500,
  MAX_HISTORY_TURNS: 10,
  MAX_TOOL_ROUNDS: 5,

  // Cache TTLs (milliseconds)
  CATALOG_TTL: 30 * 1000,
  SEARCH_TTL: 10 * 60 * 1000,
  REVIEW_SUMMARY_TTL: 6 * 60 * 60 * 1000,
  INSIGHTS_TTL: 10 * 60 * 1000,
};
