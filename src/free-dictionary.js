/**
 * Looks words up in the free dictionary at https://dictionaryapi.dev, which needs no key.
 *
 * Its text comes from Wiktionary. It has no names or acronyms, and doesn't suggest other spellings.
 * It lists sound files too, but its server refuses to send them (403 in December 2026), so they're left out.
 */

const API = "https://api.dictionaryapi.dev/api/v2/entries/en/";
const FALLBACK_PAGE = "https://en.wiktionary.org/";

const MAX_ENTRIES = 4;
const MAX_DEFINITIONS = 3;
const FETCH_TIMEOUT_MS = 10_000;
const NOT_FOUND = 404;

/**
 * @param {string} word
 * @returns {Promise<import("./merriam-webster.js").LookupResult>}
 */
export async function lookUpFree(word) {
  try {
    const response = await fetch(`${API}${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (response.status === NOT_FOUND) return { kind: "not-found" };
    if (!response.ok) return { kind: "unavailable" };
    return readFreeAnswer(await response.json());
  } catch {
    return { kind: "unavailable" };
  }
}

/** @returns {import("./merriam-webster.js").LookupResult} */
export function readFreeAnswer(items) {
  if (!Array.isArray(items)) return { kind: "unavailable" };

  const objects = items.filter(item => item && typeof item === "object");
  const entries = objects.flatMap(toEntries).slice(0, MAX_ENTRIES);
  if (entries.length === 0) return { kind: "not-found" };

  const [{ sourceUrls = [], license } = {}] = objects;
  const page = safeWiktionaryUrl(sourceUrls);
  const licenseName = typeof license?.name === "string" ? license.name : "";
  return { kind: "entries", entries, source: { name: "wiktionary", page, license: licenseName } };
}

/** Each item is one spelling, and each of its meanings is a part of speech with its own definitions. */
function toEntries(item) {
  if (typeof item.word !== "string" || !Array.isArray(item.meanings)) return [];

  const pronunciation = pronunciationOf(item);
  return item.meanings.flatMap((meaning, index) => {
    if (!meaning || !Array.isArray(meaning.definitions)) return [];
    const definitions = meaning.definitions
      .map(entry => (typeof entry?.definition === "string" ? entry.definition : ""))
      .filter(Boolean)
      .slice(0, MAX_DEFINITIONS);
    if (definitions.length === 0) return [];

    return [{
      headword: item.word,
      partOfSpeech: typeof meaning.partOfSpeech === "string" ? meaning.partOfSpeech : "",
      // The pronunciation belongs to the whole item, so only its first meaning shows it.
      pronunciation: index === 0 ? pronunciation : "",
      audioUrl: "",
      definitions,
      labels: [],
    }];
  });
}

function pronunciationOf(item) {
  if (typeof item.phonetic === "string" && item.phonetic) return item.phonetic;
  if (!Array.isArray(item.phonetics)) return "";
  return item.phonetics.find(phonetic => typeof phonetic?.text === "string" && phonetic.text)?.text ?? "";
}

/** Keeps only HTTPS links on wiktionary.org so untrusted API fields can never inject javascript: URLs. */
function safeWiktionaryUrl(sourceUrls) {
  if (!Array.isArray(sourceUrls)) return FALLBACK_PAGE;
  // An inflected form lists its base word's page too, with its own page last.
  for (let i = sourceUrls.length - 1; i >= 0; i--) {
    const candidate = sourceUrls[i];
    if (typeof candidate !== "string") continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === "https:" && (parsed.hostname === "wiktionary.org" || parsed.hostname.endsWith(".wiktionary.org"))) {
        return parsed.href;
      }
    } catch {
      continue;
    }
  }
  return FALLBACK_PAGE;
}
