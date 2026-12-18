const mongoose = require("mongoose");

const llm = require("../ai/llm");
const { chat } = require("../ai/chatService");
const { smartSearch } = require("../ai/smartSearch");
const {
  getSimilarProducts,
  getFrequentlyBought,
  getPopularProducts,
  getForYou,
} = require("../ai/recommendations");
const { getCartOffers } = require("../ai/offers");
const { analyzeReviews } = require("../ai/reviewAnalyzer");
const { getAdminInsights } = require("../ai/adminInsights");
const { generateDescription } = require("../ai/descriptionGenerator");

// one place to turn errors into JSON responses
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (error.status && error.status < 500) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    console.error(`AI Error [${req.method} ${req.originalUrl}]:`, error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong. Please try again.",
    });
  }
};

const requireProductId = (req) => {
  const { productId } = req.params;

  if (!mongoose.isValidObjectId(productId)) {
    const error = new Error("Invalid product ID");
    error.status = 400;
    throw error;
  }

  return productId;
};

// GET /api/ai/status
const getStatus = handle(async (req, res) => {
  res.json({
    success: true,
    aiEnabled: llm.isConfigured(),
    features: [
      "chat",
      "smart-search",
      "recommendations",
      "cart-offers",
      "review-summary",
      "admin-insights",
    ],
  });
});

// POST /api/ai/chat
const postChat = handle(async (req, res) => {
  const { message, history } = req.body || {};

  const reply = await chat({
    message,
    history,
    user: req.user,
  });

  res.json({ success: true, ...reply });
});

// GET /api/ai/search?q=
const getSmartSearch = handle(async (req, res) => {
  const result = await smartSearch(req.query.q, { limit: 12 });
  res.json({ success: true, ...result });
});

// GET /api/ai/recommendations/similar/:productId
const getSimilar = handle(async (req, res) => {
  const products = await getSimilarProducts(requireProductId(req), 6);
  res.json({ success: true, products });
});

// GET /api/ai/recommendations/frequently-bought/:productId
const getBoughtTogether = handle(async (req, res) => {
  const products = await getFrequentlyBought(requireProductId(req), 4);
  res.json({ success: true, products });
});

// GET /api/ai/recommendations/popular
const getPopular = handle(async (req, res) => {
  const products = await getPopularProducts(8);
  res.json({ success: true, products });
});

// GET /api/ai/recommendations/for-you   (login required)
const getRecommendedForYou = handle(async (req, res) => {
  const data = await getForYou(req.user.userId, 8);
  res.json({ success: true, ...data });
});

// GET /api/ai/cart-offers   (login required)
const getOffersForCart = handle(async (req, res) => {
  const offers = await getCartOffers(req.user.userId);
  res.json({ success: true, ...offers });
});

// GET /api/ai/review-summary/:productId
const getReviewSummary = handle(async (req, res) => {
  const data = await analyzeReviews(requireProductId(req));
  res.json({ success: true, ...data });
});

// GET /api/ai/admin/insights?refresh=1   (admin)
const getInsights = handle(async (req, res) => {
  const insights = await getAdminInsights({
    refresh: req.query.refresh === "1",
  });
  res.json({ success: true, insights });
});

// POST /api/ai/admin/generate-description   (admin)
const postGenerateDescription = handle(async (req, res) => {
  if (!llm.isConfigured()) {
    return res.status(503).json({
      success: false,
      message: "AI is not configured on the server (GEMINI_API_KEY missing).",
    });
  }

  try {
    const description = await generateDescription(req.body || {});
    res.json({ success: true, description });
  } catch (error) {
    if (error.name === "AiUnavailableError") {
      return res.status(503).json({
        success: false,
        message: "AI service is busy right now. Please try again in a moment.",
      });
    }
    throw error;
  }
});

module.exports = {
  getStatus,
  postChat,
  getSmartSearch,
  getSimilar,
  getBoughtTogether,
  getPopular,
  getRecommendedForYou,
  getOffersForCart,
  getReviewSummary,
  getInsights,
  postGenerateDescription,
};
