// Small text helpers shared by the pipeline steps and by rules.js.
// They are how plain code compares two pieces of text without any AI.

// Small words that carry no meaning and are ignored when comparing texts.
export const SMALL_WORDS = ["the", "a", "an", "and", "or", "but", "for", "in", "on", "of", "to", "is", "are", "was",
  "were", "be", "been", "do", "does", "did", "has", "have", "had", "what", "which", "who", "where", "when", "why",
  "how", "that", "this", "these", "those", "with", "from", "by", "at", "as", "it", "its", "their", "they", "also",
  "can", "you", "your", "our", "we", "my", "i", "not", "such", "than", "into", "about", "should", "would",
  "could", "will", "use", "get", "need", "want", "any", "some", "there", "much", "many", "one"];

// Two words count as "the same word" if their first 5 letters match.
// So "sourced" matches "sources", and "estate" matches "estates".
const STEM_LETTERS = 5;

// Squeezes all runs of spaces and line breaks into single spaces.
export function tidy(text) {
  return text.replace(/\s+/g, " ").trim();
}

// Removes citation tags like [S1] or [F12] and tidies the spaces left behind.
export function removeTags(text) {
  return text
    .replace(/\s*\[[SF]\d+\]/g, "")
    .replace(/\s+([.,])/g, "$1")
    .trim();
}

// Splits text into lowercase words: "Best Espresso?" → ["best", "espresso"]
export function words(text) {
  return text.toLowerCase().match(/[a-z0-9]+/g) || [];
}

// Shortens a word to its first letters, so different endings still match.
export function stem(word) {
  return word.slice(0, STEM_LETTERS);
}

// The meaningful words of a text, in full, each one once ("roasters" and "roaster" count as one).
// "Siolim sources coffee from estates" → ["siolim", "sources", "coffee", "estates"]
export function mainWords(text) {
  const seen = new Set();
  return words(text).filter((word) => {
    if (word.length <= 2 || SMALL_WORDS.includes(word) || seen.has(stem(word))) return false;
    seen.add(stem(word));
    return true;
  });
}

// The same words, shortened so different endings match.
// "Siolim sources coffee from estates" → ["sioli", "sourc", "coffe", "estat"]
export function keyWords(text) {
  return mainWords(text).map(stem);
}

// Every number in a text: "Rs. 1,200 for 250 g" → ["1200", "250"]
export function numbersIn(text) {
  const withoutCommas = text.replace(/(\d),(\d)/g, "$1$2"); // 1,200 → 1200
  return withoutCommas.match(/\d+(\.\d+)?/g) || [];
}

// How much of `text` is backed by `reference`:
// the share (0 to 1) of the key words in `text` that also appear in `reference`.
export function sharedShare(text, reference) {
  const textWords = keyWords(text);
  if (textWords.length === 0) return 1;
  const referenceWords = new Set(keyWords(reference));
  const shared = textWords.filter((word) => referenceWords.has(word));
  return shared.length / textWords.length;
}

// True if the word or phrase appears in the text as a whole word (not inside another word).
// hasWord("the finest beans", "finest") → true;  hasWord("refinest", "finest") → false
export function hasWord(text, phrase) {
  const escaped = phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(text.toLowerCase());
}

// The names in a sentence: capitalised words that are not the first word.
// "Coffee is grown in Chikmagalur by Ashok Patre." → ["Chikmagalur", "Ashok", "Patre"]
export function namesIn(sentence) {
  const tokens = sentence.split(/\s+/).slice(1); // skip the first word; it is always capitalised
  return tokens
    .map((token) => token.replace(/[^A-Za-z]/g, " ").trim().split(" ")[0]) // "Siolim's," → "Siolim"
    .filter((token) => /^[A-Z][a-z]+/.test(token));
}

// Short forms that end in a full stop but do not end a sentence.
export const ABBREVIATIONS = ["Dr", "Mr", "Mrs", "Ms", "Prof", "St", "Mt", "No", "Rs", "vs", "Jr", "Sr", "Ltd", "Inc", "Co", "Pvt"];

// True if a piece of text ends with one of the short forms above, e.g. "… Clinic: Dr."
function endsWithAbbreviation(text) {
  const lastWord = text.split(/\s+/).pop().replace(/^[^A-Za-z]+/, ""); // "(Dr." → "Dr."
  return ABBREVIATIONS.some((short) => lastWord.toLowerCase() === `${short.toLowerCase()}.`);
}

// Splits a paragraph into sentences.
// It splits after . ! or ? when a capital letter follows, but not after an initial like
// "K.S. Vaidyanathan" and not after a short form like "Dr." or "Mrs."
export function splitSentences(paragraph) {
  // The first part of the pattern says: do not split right after a single capital letter and a
  // full stop (an initial, as in "K.S. Vaidyanathan"). "UTZ." still ends a sentence.
  const pieces = paragraph.split(/(?<!(?:^|[^A-Za-z])[A-Z]\.)(?<=[.!?])\s+(?=[A-Z"“])/);

  // Join a piece back to the next one when it stopped at a short form ("… by Dr." + "Shroti …").
  const sentences = [];
  for (const piece of pieces) {
    const previous = sentences[sentences.length - 1];
    if (previous && endsWithAbbreviation(previous)) {
      sentences[sentences.length - 1] = `${previous} ${piece}`;
    } else {
      sentences.push(piece);
    }
  }
  return sentences.map(tidy).filter(Boolean);
}
