import API from "./axios";

// All AI calls go to the backend (/api/ai/*).
// The Gemini API key lives ONLY on the server.

export const aiChat = (message, history) =>
  API.post("/ai/chat", { message, history }, { timeout: 45000 });

export const aiSearch = (q) => API.get("/ai/search", { params: { q } });

export const aiSimilar = (productId) =>
  API.get(`/ai/recommendations/similar/${productId}`);

export const aiFrequentlyBought = (productId) =>
  API.get(`/ai/recommendations/frequently-bought/${productId}`);

export const aiPopular = () => API.get("/ai/recommendations/popular");

export const aiForYou = () => API.get("/ai/recommendations/for-you");

export const aiCartOffers = () => API.get("/ai/cart-offers");

export const aiReviewSummary = (productId) =>
  API.get(`/ai/review-summary/${productId}`);

export const aiAdminInsights = (refresh = false) =>
  API.get("/ai/admin/insights", { params: refresh ? { refresh: 1 } : {} });

export const aiGenerateDescription = (payload) =>
  API.post("/ai/admin/generate-description", payload);
