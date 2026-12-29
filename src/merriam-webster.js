/**
 * Looks words up in Merriam-Webster's Collegiate Dictionary and turns the answer into what the card shows.
 *
 * The JSON format is documented at https://dictionaryapi.com/products/json.
 */

const API = "https://www.dictionaryapi.com/api/v3/references/collegiate/json/";
export const AUDIO = "https://media.merriam-webster.com/audio/prons/en/us/mp3/";

const AUDIO_ORIGIN = "https://media.merriam-webster.com";
const AUDIO_PATH_PATTERN = /^\/audio\/prons\/en\/us\/mp3\/(?:[a-z]|bix|gg|number)\/[^/]+\.mp3$/;

const MAX_ENTRIES = 4;
const FETCH_TIMEOUT_MS = 10_000;

/**
 * @typedef {object} Entry
 * @property {string} headword - with "·" between syllables
 * @property {string} partOfSpeech
 * @property {string} pronunciation - with the marks its dictionary puts around it, or ""
 * @property {string} audioUrl - or ""
 * @property {string[]} definitions
 * @property {string[]} labels - warnings to show beside the word, e.g. "offensive"
 */

/**
 * Who wrote the definitions, so the card can credit them.
 *
 * @typedef {{name: "merriam-webster"} | {name: "wiktionary", page: string, license: string}} Source
 */

/**
 * @typedef {{kind: "entries", entries: Entry[], source: Source}
 *   | {kind: "suggestions", suggestions: string[], source: Source}
 *   | {kind: "not-found"} | {kind: "bad-key"} | {kind: "unavailable"}} LookupResult
 */

/** @type {Source} */
const SOURCE = { name: "merriam-webster" };

/**
 * Looks up one word or short phrase.
 *
 * @param {string} word
 * @param {string} key - the user's own API key
 * @returns {Promise<LookupResult>}
 */
export async function lookUp(word, key) {
  let body;
  try {
    const response = await fetch(`${API}${encodeURIComponent(word)}?key=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return { kind: "unavailable" };
    body = await response.text();
  } catch {
    return { kind: "unavailable" };
  }
  return readAnswer(body, word);
}

/**
 * Parses a raw Collegiate Dictionary response into entries, spelling suggestions, or an error kind.
 *
 * @param {string} body - the API's raw answer
 * @param {string} word - the word that was asked for
 * @returns {LookupResult}
 */
export function readAnswer(body, word) {
  // A rejected key comes back as a plain sentence with status 200, not as JSON.
  if (/^\s*(invalid api key|key is required)/i.test(body)) return { kind: "bad-key" };

  let items;
  try {
    items = JSON.parse(body);
  } catch {
    return { kind: "unavailable" };
  }

  if (!Array.isArray(items)) return { kind: "unavailable" };
  if (items.length === 0) return { kind: "not-found" };

  // An unknown word is answered with a list of similar spellings instead of entries.
  if (typeof items[0] === "string") {
    const suggestions = items.filter(item => typeof item === "string").slice(0, 6);
    return { kind: "suggestions", suggestions, source: SOURCE };
  }

  // Each entry object holds: meta.stems (matched forms), hwi.hw (headword with "*" syllable breaks),
  // hwi.prs (pronunciations + sound.audio), fl (part of speech), shortdef, and cxs (cross-references).
  const objects = items.filter(item => item && typeof item === "object");
  const entries = matching(objects, word)
    .map(toEntry)
    .filter(entry => entry.headword && entry.definitions.length > 0)
    .slice(0, MAX_ENTRIES);
  return entries.length > 0 ? { kind: "entries", entries, source: SOURCE } : { kind: "not-found" };
}

/** Keeps the entries for the word itself: asking for "run" also returns "run across" and other phrases. */
function matching(items, word) {
  const wanted = word.toLowerCase();
  const exact = items.filter(item =>
    Array.isArray(item.meta?.stems) && item.meta.stems.some(stem => typeof stem === "string" && stem.toLowerCase() === wanted));
  return exact.length > 0 ? exact : items.slice(0, 1);
}

/** @returns {Entry} */
function toEntry(item) {
  const pronunciations = Array.isArray(item.hwi?.prs) ? item.hwi.prs : [];
  const soundName = pronunciations.find(pronunciation => typeof pronunciation?.sound?.audio === "string")?.sound.audio ?? "";
  const shortdef = Array.isArray(item.shortdef) ? item.shortdef.filter(text => typeof text === "string" && text.length > 0) : [];
  const rawHeadword = typeof item.hwi?.hw === "string" ? item.hwi.hw : "";
  const mwPronunciation = typeof pronunciations[0]?.mw === "string" ? pronunciations[0].mw : "";

  return {
    headword: rawHeadword.replaceAll("*", "·"),
    partOfSpeech: typeof item.fl === "string" ? item.fl : "",
    pronunciation: mwPronunciation ? `\\${mwPronunciation}\\` : "",
    audioUrl: audioUrl(soundName),
    definitions: shortdef.length > 0 ? shortdef : crossReferences(item),
    labels: item.meta?.offensive ? ["offensive"] : [],
  };
}

/** A less common spelling has no definition of its own, only a pointer such as "less common spelling of bologna". */
function crossReferences(item) {
  if (!Array.isArray(item.cxs)) return [];
  return item.cxs.flatMap(reference => {
    if (typeof reference?.cxl !== "string" || !Array.isArray(reference.cxtis)) return [];
    // Target strings can carry homograph suffixes like "bologna:1"; strip them for display.
    const targets = reference.cxtis
      .map(target => (typeof target?.cxt === "string" ? target.cxt.replace(/:\d+$/, "") : ""))
      .filter(Boolean);
    return targets.length > 0 ? [`${reference.cxl} ${targets.join(", ")}`] : [];
  });
}

/** Builds the sound file's address. The folder rules are section 2.6 of the format's documentation. */
export function audioUrl(name) {
  if (typeof name !== "string" || name.length === 0) return "";
  let folder = name[0].toLowerCase();
  if (name.startsWith("bix")) folder = "bix";
  else if (name.startsWith("gg")) folder = "gg";
  else if (/^[^a-z]/i.test(name)) folder = "number";
  return `${AUDIO}${folder}/${encodeURIComponent(name)}.mp3`;
}

/** Verifies an audio URL points strictly to a Merriam-Webster MP3 with no path traversal or query smuggling. */
export function isAllowedAudioUrl(rawUrl) {
  if (typeof rawUrl !== "string") return false;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  return parsed.origin === AUDIO_ORIGIN
    && !parsed.search
    && !parsed.hash
    && AUDIO_PATH_PATTERN.test(parsed.pathname);
}
