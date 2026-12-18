// ======================================================
// AI SMART SEARCH
// natural language (Marathi / Hindi / English) -> filters
//
//  1. rules parser  (instant, free, offline)
//  2. LLM parser    (only for conversational queries)
//  3. fuzzy ranking over the real MongoDB catalogue
// ======================================================

const llm = require("./llm");
const TTLCache = require("./cache");
const { SEARCH_TTL } = require("./config");
const { parseQuery, looksConversational } = require("./queryParser");
const { searchProducts, getCatalog } = require("./catalog");

const cache = new TTLCache(300);

const SEARCH_SYSTEM = `You convert a grocery-shop search sentence into JSON filters.
The customer may write Marathi, Hindi, English or a mix, with spelling mistakes.
Return ONLY JSON in this exact shape:
{"keywords": string[], "maxPrice": number|null, "minPrice": number|null,
 "sort": "low-to-high"|"high-to-low"|null, "category": string|null}
Rules:
- "keywords" are product words translated to simple ENGLISH grocery terms
  (e.g. साबण -> "soap", तांदूळ -> "rice"). Fix spelling mistakes. Drop filler words.
- Use maxPrice / minPrice only if the sentence mentions a budget (in rupees).
- "sort" = "low-to-high" only if the customer asks for cheap / स्वस्त.
- "category" only if a product category is clearly named, else null.
- Never add products the customer did not ask for.`;

const sanitize = (data, fallback) => {
  if (!data || typeof data !== "object") return fallback;

  const toPrice = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const keywords = Array.isArray(data.keywords)
    ? data.keywords
        .filter((k) => typeof k === "string" && k.trim())
        .map((k) => k.trim().slice(0, 40))
        .slice(0, 6)
    : fallback.keywords;

  return {
    keywords,
    maxPrice: toPrice(data.maxPrice) ?? fallback.maxPrice,
    minPrice: toPrice(data.minPrice) ?? fallback.minPrice,
    sort: ["low-to-high", "high-to-low"].includes(data.sort)
      ? data.sort
      : fallback.sort,
    category:
      typeof data.category === "string" && data.category.trim()
        ? data.category.trim().slice(0, 40)
        : null,
  };
};

// "Did you mean ..." - closest product word for a typo
const suggestSpelling = async (keywords) => {
  const { levenshtein } = require("./text");
  const catalog = await getCatalog();
  const words = new Set();

  for (const p of catalog) p._nameTokens.forEach((w) => w.length >= 4 && words.add(w));

  const fixed = keywords.map((k) => {
    if (k.length < 4 || words.has(k)) return k;
    let best = k;
    let bestDistance = 3;

    for (const w of words) {
      const d = levenshtein(k, w, 2);
      if (d < bestDistance) {
        best = w;
        bestDistance = d;
      }
    }

    return best;
  });

  return fixed.join(" ") !== keywords.join(" ") ? fixed.join(" ") : null;
};

const smartSearch = async (query, { limit = 12 } = {}) => {
  const q = String(query || "").trim().slice(0, 200);

  if (!q) {
    return { query: q, mode: "rules", interpretation: {}, products: [] };
  }

  const key = `${q.toLowerCase()}|${limit}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const rules = parseQuery(q);
  let filters = { ...rules, category: null };
  let mode = "rules";

  // ---------- try the LLM for conversational queries ----------
  if (llm.isConfigured() && looksConversational(q)) {
    try {
      const data = await llm.generateJSON({
        system: SEARCH_SYSTEM,
        contents: [{ role: "user", parts: [{ text: q }] }],
        temperature: 0,
        maxOutputTokens: 512,
        timeoutMs: 8000,
      });

      const cleaned = sanitize(data, { ...rules, category: null });

      if (cleaned.keywords.length || cleaned.maxPrice || cleaned.minPrice) {
        filters = cleaned;
        mode = "ai";
      }
    } catch (error) {
      console.warn("Smart search LLM failed, using rules:", error.message);
    }
  }

  let products = await searchProducts(filters, { limit });

  // LLM keywords gave nothing -> retry with the rule based ones
  if (products.length === 0 && mode === "ai") {
    products = await searchProducts({ ...rules, category: null }, { limit });
    if (products.length) {
      filters = { ...rules, category: null };
      mode = "rules";
    }
  }

  // still nothing and a category was guessed -> drop category
  if (products.length === 0 && filters.category) {
    products = await searchProducts({ ...filters, category: null }, { limit });
  }

  const result = {
    query: q,
    mode,
    interpretation: {
      keywords: filters.keywords,
      maxPrice: filters.maxPrice,
      minPrice: filters.minPrice,
      sort: filters.sort,
      category: filters.category || null,
    },
    products,
    didYouMean:
      products.length === 0 ? await suggestSpelling(filters.keywords) : null,
  };

  cache.set(key, result, SEARCH_TTL);
  return result;
};

module.exports = { smartSearch };
