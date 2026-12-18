const express = require("express");

const {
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
} = require("../controllers/aiController");

const { protect, adminOnly } = require("../middleware/authMiddleware");
const optionalAuth = require("../middleware/optionalAuth");
const { createRateLimiter } = require("../ai/rateLimit");

const router = express.Router();

// protects the free LLM quota
const chatLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: "You are sending messages too fast. Please wait a minute.",
});

const searchLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 40 });
const readLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 120 });
const adminLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 20 });

// ---------------- PUBLIC / OPTIONAL LOGIN ----------------

router.get("/status", getStatus);

router.post("/chat", optionalAuth, chatLimiter, postChat);

router.get("/search", searchLimiter, getSmartSearch);

router.get("/recommendations/popular", readLimiter, getPopular);
router.get("/recommendations/similar/:productId", readLimiter, getSimilar);
router.get(
  "/recommendations/frequently-bought/:productId",
  readLimiter,
  getBoughtTogether
);

router.get("/review-summary/:productId", readLimiter, getReviewSummary);

// ---------------- LOGIN REQUIRED ----------------

router.get(
  "/recommendations/for-you",
  protect,
  readLimiter,
  getRecommendedForYou
);

router.get("/cart-offers", protect, readLimiter, getOffersForCart);

// ---------------- ADMIN ----------------

router.get("/admin/insights", protect, adminOnly, adminLimiter, getInsights);

router.post(
  "/admin/generate-description",
  protect,
  adminOnly,
  adminLimiter,
  postGenerateDescription
);

module.exports = router;
