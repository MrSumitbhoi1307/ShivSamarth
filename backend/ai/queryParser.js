// ======================================================
// RULE BASED QUERY PARSER  (works without any LLM)
// "मला 500 रुपयांच्या आत चांगला साबण पाहिजे"
//   -> { keywords: ["साबण"], maxPrice: 500 }
// ======================================================

const {
  convertDigits,
  normalize,
  tokenize,
  expandWord,
  stripMarathiSuffix,
  STOPWORDS,
} = require("./text");

const NUM = "(\\d+(?:\\.\\d+)?)";
const CUR = "(?:rs\\.?|₹|inr|rupees?|रुपये|रुपयांच्या|रुपयाच्या|रुपया|रु\\.?)?";

// patterns are tested on text where digits are already ASCII
const MAX_PATTERNS = [
  new RegExp(`(?:under|below|within|less than|upto|up to|max(?:imum)?|budget(?: of)?|not more than)\\s*${CUR}\\s*${NUM}`, "iu"),
  new RegExp(`${NUM}\\s*${CUR}\\s*(?:च्या|चा|चे|के|की)?\\s*(?:आत|आतले|आतील|खाली|अंदर|च्या आत|पेक्षा कमी|से कम|पर्यंत|तक)`, "iu"),
  new RegExp(`(?:पर्यंत|तक|आत|अंदर|खाली)\\s*${CUR}\\s*${NUM}`, "iu"),
];

const MIN_PATTERNS = [
  new RegExp(`(?:above|over|more than|at least|minimum|min)\\s*${CUR}\\s*${NUM}`, "iu"),
  new RegExp(`${NUM}\\s*${CUR}\\s*(?:च्या|के|की)?\\s*(?:वर|पेक्षा जास्त|से ज्यादा|से ऊपर|ऊपर)`, "iu"),
];

const BETWEEN = new RegExp(
  `(?:between|from)\\s*${CUR}\\s*${NUM}\\s*(?:and|to|-)\\s*${CUR}\\s*${NUM}`,
  "iu"
);

const CHEAP_WORDS = /(cheap|cheapest|lowest price|low price|स्वस्त|सस्ता|सस्ती|कमी किमतीचे)/iu;
const EXPENSIVE_WORDS = /(premium|expensive|costliest|महाग|महंगा)/iu;
const DISCOUNT_WORDS = /(discount|offer|sale|deal|सूट|ऑफर|छूट)/iu;

/**
 * @returns {{ keywords: string[], maxPrice: number|null, minPrice: number|null,
 *             sort: string|null, wantsOffers: boolean }}
 */
const parseQuery = (rawQuery = "") => {
  let text = convertDigits(String(rawQuery)).toLowerCase();

  let maxPrice = null;
  let minPrice = null;

  // ---------- price range ----------
  const between = text.match(BETWEEN);
  if (between) {
    minPrice = Number(between[1]);
    maxPrice = Number(between[2]);
    text = text.replace(BETWEEN, " ");
  }

  // ---------- max price ----------
  if (maxPrice === null) {
    for (const pattern of MAX_PATTERNS) {
      const match = text.match(pattern);
      if (match) {
        maxPrice = Number(match[1]);
        text = text.replace(pattern, " ");
        break;
      }
    }
  }

  // ---------- min price ----------
  if (minPrice === null) {
    for (const pattern of MIN_PATTERNS) {
      const match = text.match(pattern);
      if (match) {
        minPrice = Number(match[1]);
        text = text.replace(pattern, " ");
        break;
      }
    }
  }

  // ---------- sort / intent ----------
  let sort = null;
  if (CHEAP_WORDS.test(text)) sort = "low-to-high";
  else if (EXPENSIVE_WORDS.test(text)) sort = "high-to-low";

  const wantsOffers = DISCOUNT_WORDS.test(text);

  // ---------- keywords ----------
  const keywords = [];

  for (const token of tokenize(text)) {
    if (STOPWORDS.has(token)) continue;
    if (/^\d+$/.test(token)) continue; // stray numbers
    if (token.length < 2) continue;

    const stripped = stripMarathiSuffix(token);
    const word = expandWord(token).length ? token : stripped || token;

    if (STOPWORDS.has(word)) continue;
    if (!keywords.includes(word)) keywords.push(word);
  }

  return { keywords, maxPrice, minPrice, sort, wantsOffers };
};

// Is the sentence "natural language" (worth sending to the LLM)?
const looksConversational = (query = "") => {
  const words = normalize(query).split(" ").filter(Boolean);
  const parsed = parseQuery(query);

  return (
    words.length > 3 ||
    parsed.maxPrice !== null ||
    parsed.minPrice !== null ||
    /[\u0900-\u097F]/.test(query)
  );
};

module.exports = { parseQuery, looksConversational, expandWord };
