// ======================================================
// TEXT HELPERS
// Normalisation, tokenising, fuzzy matching and a small
// Marathi / Hindi -> English grocery dictionary.
// ======================================================

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

const convertDigits = (text = "") =>
  String(text).replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));

const hasDevanagari = (text = "") => /[\u0900-\u097F]/.test(text);

// lowercase + remove punctuation (keeps letters/marks/numbers of any language)
const normalize = (text = "") =>
  convertDigits(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const tokenize = (text = "") => {
  const n = normalize(text);
  return n ? n.split(" ") : [];
};

// ------------------------------------------------------
// Levenshtein distance with an early exit
// ------------------------------------------------------

const levenshtein = (a, b, maxDistance = 3) => {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > maxDistance) return maxDistance + 1;

  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);

  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;

    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost
      );
      current[j] = value;
      if (value < rowMin) rowMin = value;
    }

    if (rowMin > maxDistance) return maxDistance + 1;
    previous = current;
  }

  return previous[b.length];
};

// ------------------------------------------------------
// Score how well ONE query word matches ONE text word
//   1.0 exact | 0.85 prefix | 0.7 / 0.6 spelling mistake
// ------------------------------------------------------

const wordScore = (queryWord, textWord) => {
  if (!queryWord || !textWord) return 0;
  if (queryWord === textWord) return 1;

  if (queryWord.length >= 3) {
    if (textWord.startsWith(queryWord)) return 0.85;
    if (queryWord.startsWith(textWord) && textWord.length >= 4) return 0.7;
  }

  if (queryWord.length >= 4) {
    const maxDistance = queryWord.length >= 8 ? 2 : 1;
    const distance = levenshtein(queryWord, textWord, maxDistance);

    if (distance <= maxDistance) {
      return distance === 1 ? 0.7 : 0.6;
    }
  }

  return 0;
};

// best score of a query word against a list of text words
const bestWordScore = (queryWord, textWords) => {
  let best = 0;

  for (const word of textWords) {
    const s = wordScore(queryWord, word);
    if (s > best) best = s;
    if (best === 1) break;
  }

  return best;
};

// ------------------------------------------------------
// Marathi / Hindi -> English grocery words
// (the shop catalogue is usually written in English)
// ------------------------------------------------------

const SYNONYMS = {
  // grains, flour, pulses
  तांदूळ: ["rice"], चावल: ["rice"], तांदुळ: ["rice"], तांदळ: ["rice"], तांदुळा: ["rice"],
  गहू: ["wheat"], गेहूं: ["wheat"], गेहू: ["wheat"],
  पीठ: ["flour", "atta"], आटा: ["atta", "flour"], मैदा: ["maida"],
  रवा: ["rava", "suji", "semolina"], सूजी: ["suji", "rava", "semolina"],
  पोहे: ["poha"], पोहा: ["poha"],
  डाळ: ["dal", "lentil"], दाल: ["dal", "lentil"],
  तूर: ["toor", "tur"], अरहर: ["toor", "tur"],
  मूग: ["moong", "mung"], मसूर: ["masoor"], उडीद: ["urad"],
  हरभरा: ["chana"], चना: ["chana"], बेसन: ["besan"],
  साबुदाणा: ["sabudana"], साबूदाना: ["sabudana"],
  // kitchen basics
  साखर: ["sugar"], चीनी: ["sugar"], शक्कर: ["sugar"],
  मीठ: ["salt"], नमक: ["salt"], गूळ: ["jaggery"], गुड़: ["jaggery"],
  तेल: ["oil"], तूप: ["ghee"], घी: ["ghee"],
  शेंगदाणे: ["peanut", "groundnut"], मूंगफली: ["peanut", "groundnut"],
  // spices
  मसाला: ["masala", "spice"], हळद: ["turmeric", "haldi"], हल्दी: ["turmeric", "haldi"],
  तिखट: ["chilli", "chili"], मिरची: ["chilli", "chili"], मिर्च: ["chilli", "chili"],
  जिरे: ["jeera", "cumin"], जीरा: ["jeera", "cumin"], मोहरी: ["mustard"], धणे: ["coriander"],
  // dairy
  दूध: ["milk"], दही: ["curd", "dahi"], पनीर: ["paneer"],
  लोणी: ["butter"], मक्खन: ["butter"], चीज: ["cheese"],
  अंडी: ["egg"], अंडे: ["egg"],
  // veg / fruit
  कांदा: ["onion"], प्याज: ["onion"], बटाटा: ["potato"], आलू: ["potato"],
  कांद्य: ["onion"], बटाट्: ["potato"],
  टोमॅटो: ["tomato"], टमाटर: ["tomato"], लसूण: ["garlic"], आले: ["ginger"], अदरक: ["ginger"],
  केळी: ["banana"], केला: ["banana"], सफरचंद: ["apple"], सेब: ["apple"],
  // drinks, snacks
  चहा: ["tea"], चाय: ["tea"], कॉफी: ["coffee"],
  बिस्कीट: ["biscuit"], बिस्किट: ["biscuit"], पाणी: ["water"], पानी: ["water"],
  ब्रेड: ["bread"], पाव: ["bread"], नूडल्स: ["noodles"], मॅगी: ["maggi", "noodles"],
  // personal / home care
  साबण: ["soap"], साबुन: ["soap"], शाम्पू: ["shampoo"], शैम्पू: ["shampoo"],
  टूथपेस्ट: ["toothpaste"], पेस्ट: ["toothpaste"], ब्रश: ["brush"],
  सर्फ: ["detergent", "surf"], डिटर्जंट: ["detergent"], डिटर्जेंट: ["detergent"],
  फिनाईल: ["phenyl"], अगरबत्ती: ["agarbatti", "incense"], कापूर: ["camphor"],
};

// Marathi suffixes people attach to words (तांदळाचे, साबणाचा ...)
const stripMarathiSuffix = (word) =>
  word.replace(/(ाचे|ाचा|ाची|ाला|ात|ांचे|ांना|चे|चा|ची|ला|ना)$/u, "");

const expandWord = (word) => {
  if (SYNONYMS[word]) return SYNONYMS[word];

  const stripped = stripMarathiSuffix(word);
  if (stripped && SYNONYMS[stripped]) return SYNONYMS[stripped];

  return [];
};

// words that carry no product meaning
const STOPWORDS = new Set([
  // english
  "a", "an", "the", "i", "me", "my", "want", "need", "show", "give", "get",
  "find", "search", "looking", "for", "of", "in", "on", "to", "and", "or",
  "please", "pls", "some", "any", "good", "best", "better", "nice", "quality",
  "product", "products", "item", "items", "with", "under", "below", "within",
  "above", "over", "than", "less", "more", "cheap", "cheapest", "budget",
  "rs", "rupees", "rupee", "inr", "price", "is", "are", "do", "you", "have",
  "buy", "can", "will", "available", "stock", "offer", "offers", "deal",
  "deals", "sale", "discount", "discounts",
  // marathi / hindi
  "मला", "मुझे", "पाहिजे", "हवा", "हवी", "हवे", "चाहिए", "दाखव", "दाखवा",
  "दिखाओ", "दिखाइए", "द्या", "दे", "द्यायचा", "चांगला", "चांगली", "चांगले",
  "अच्छा", "अच्छी", "अच्छे", "आणि", "और", "आहे", "आहेत", "है", "हैं", "का",
  "की", "के", "च्या", "चा", "ची", "चे", "रुपये", "रुपयांच्या", "रुपया",
  "रु", "आत", "अंदर", "खाली", "वर", "कमी", "से", "पेक्षा", "स्वस्त", "सस्ता",
  "सस्ती", "ऑफर", "सूट", "छूट", "एक", "काही", "कुछ", "साठी", "लिए", "मध्ये", "में",
]);

module.exports = {
  convertDigits,
  hasDevanagari,
  normalize,
  tokenize,
  levenshtein,
  wordScore,
  bestWordScore,
  expandWord,
  stripMarathiSuffix,
  STOPWORDS,
  SYNONYMS,
};
