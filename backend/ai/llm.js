// ======================================================
// LLM CLIENT (Google Gemini - REST)
// ------------------------------------------------------
// - Uses the built-in fetch of Node 18+ (no extra package)
// - API key stays on the server (never sent to browser)
// - Supports: system prompt, function calling, JSON output
// To switch provider (OpenAI etc.) only this file changes.
// ======================================================

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

class AiUnavailableError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "AiUnavailableError";
    this.status = status;
  }
}

const isConfigured = () => Boolean(process.env.GEMINI_API_KEY);

const getModel = () => process.env.GEMINI_MODEL || "gemini-2.5-flash";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Calls Gemini generateContent.
 *
 * @param {object}   opts
 * @param {string}   [opts.system]       system instruction
 * @param {Array}    opts.contents       [{ role: "user"|"model", parts: [...] }]
 * @param {Array}    [opts.tools]        function declarations
 * @param {boolean}  [opts.json]         force JSON output
 * @param {number}   [opts.temperature]
 * @param {number}   [opts.maxOutputTokens]
 * @param {number}   [opts.timeoutMs]
 */
const generate = async ({
  system,
  contents,
  tools,
  json = false,
  temperature = 0.4,
  maxOutputTokens = 2048,
  timeoutMs = 25000,
}) => {
  if (!isConfigured()) {
    throw new AiUnavailableError("GEMINI_API_KEY is not configured");
  }

  const body = {
    contents,
    generationConfig: { temperature, maxOutputTokens },
  };

  if (system) {
    body.systemInstruction = { parts: [{ text: system }] };
  }

  if (tools && tools.length > 0) {
    body.tools = [{ functionDeclarations: tools }];
    body.toolConfig = { functionCallingConfig: { mode: "AUTO" } };
  }

  if (json) {
    body.generationConfig.responseMimeType = "application/json";
  }

  if (process.env.GEMINI_THINKING_BUDGET !== undefined) {
    body.generationConfig.thinkingConfig = {
      thinkingBudget: Number(process.env.GEMINI_THINKING_BUDGET),
    };
  }

  const url = `${BASE_URL}/${getModel()}:generateContent`;

  let lastError;

  // one retry for temporary errors (429 / 5xx)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        const retryable = response.status === 429 || response.status >= 500;

        lastError = new AiUnavailableError(
          `Gemini API error ${response.status}: ${text.slice(0, 300)}`,
          response.status
        );

        if (retryable && attempt === 0) {
          await sleep(800);
          continue;
        }

        throw lastError;
      }

      const data = await response.json();
      const candidate = data?.candidates?.[0];

      if (!candidate?.content) {
        const reason =
          data?.promptFeedback?.blockReason ||
          candidate?.finishReason ||
          "EMPTY_RESPONSE";
        throw new AiUnavailableError(`Gemini returned no content (${reason})`);
      }

      const parts = candidate.content.parts || [];

      return {
        // keep the original content so thought signatures are preserved
        content: candidate.content,
        parts,
        text: parts
          .filter((p) => typeof p.text === "string" && !p.thought)
          .map((p) => p.text)
          .join("")
          .trim(),
        functionCalls: parts
          .filter((p) => p.functionCall)
          .map((p) => p.functionCall),
        finishReason: candidate.finishReason,
      };
    } catch (error) {
      if (error instanceof AiUnavailableError) {
        throw error;
      }

      lastError = new AiUnavailableError(
        error.name === "AbortError"
          ? "Gemini request timed out"
          : `Gemini request failed: ${error.message}`
      );

      if (attempt === 0) {
        await sleep(500);
        continue;
      }

      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new AiUnavailableError("Gemini request failed");
};

/**
 * Same as generate() but parses a JSON answer.
 * Returns null when the model did not return valid JSON.
 */
const generateJSON = async (opts) => {
  const result = await generate({ ...opts, json: true });

  let text = result.text.trim();

  // strip ```json fences if the model added them
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");

  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");

    if (start !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return null;
      }
    }

    return null;
  }
};

module.exports = {
  AiUnavailableError,
  isConfigured,
  getModel,
  generate,
  generateJSON,
};
