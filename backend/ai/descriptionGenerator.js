// ======================================================
// AI PRODUCT DESCRIPTION  (admin helper)
// ======================================================

const llm = require("./llm");

const SYSTEM = `You write product descriptions for an Indian online grocery shop.
Write 2-3 simple, honest sentences (max 450 characters) in English.
Use only facts that can be known from the product name, category and unit.
Do NOT invent brand claims, certifications, ingredients, origin, health claims or numbers.
Return ONLY the description text, no quotes, no markdown.`;

const generateDescription = async ({ name, category, unit }) => {
  const cleanName = String(name || "").trim().slice(0, 100);

  if (!cleanName) {
    const error = new Error("Product name is required");
    error.status = 400;
    throw error;
  }

  const prompt = `Product name: ${cleanName}\nCategory: ${String(category || "General").slice(0, 60)}\nSold by: ${String(unit || "unit").slice(0, 20)}`;

  const result = await llm.generate({
    system: SYSTEM,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    temperature: 0.6,
    maxOutputTokens: 400,
    timeoutMs: 12000,
  });

  return result.text.replace(/^["'`]+|["'`]+$/g, "").slice(0, 600);
};

module.exports = { generateDescription };
