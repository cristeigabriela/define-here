/** Pure helpers for choosing a voice and chunking cards for Chrome TTS. */

const MAX_SPEECH_CHARS = 4000;
const MAX_CHUNK_CHARS = 220;

/**
 * Picks Chrome's Google US English voice when available so Windows doesn't fall back to slow SAPI5 pauses.
 *
 * @param {Array<{voiceName?: string, lang?: string}>} voices
 * @returns {string | undefined}
 */
export function pickEnglishVoice(voices) {
  if (!Array.isArray(voices)) return undefined;
  const exact = voices.find(voice => voice?.voiceName === "Google US English");
  if (exact) return exact.voiceName;
  const googleEnUs = voices.find(voice => /^Google /i.test(voice?.voiceName ?? "") && /^en-US\b/i.test(voice?.lang ?? ""));
  if (googleEnUs) return googleEnUs.voiceName;
  const googleEn = voices.find(voice => /^Google /i.test(voice?.voiceName ?? "") && /^en\b/i.test(voice?.lang ?? ""));
  return googleEn?.voiceName;
}

export function pickSpeechVoice(voices, language) {
  if (language === "pt") {
    const brazilianVoices = voices.filter(voice => voice.lang?.toLowerCase() === "pt-br");
    const voice = brazilianVoices.find(voice => /^Google /i.test(voice.voiceName)) ?? brazilianVoices[0];
    return voice?.voiceName ? { lang: "pt-BR", voiceName: voice.voiceName } : { lang: "pt-BR" };
  }
  const voiceName = pickEnglishVoice(voices);
  return voiceName ? { lang: "en-US", voiceName } : { lang: "en-US" };
}

/**
 * Splits prose into sentence-sized chunks so remote TTS engines start fast and never cut off long cards.
 *
 * @param {string} rawText
 * @param {number} [maxChars]
 * @returns {string[]}
 */
export function splitSpeechChunks(rawText, maxChars = MAX_CHUNK_CHARS) {
  if (typeof rawText !== "string") return [];
  const text = rawText.replace(/\s+/g, " ").trim().slice(0, MAX_SPEECH_CHARS);
  if (!text) return [];
  if (text.length <= maxChars) return [text];

  const sentences = text.match(/[^.!?]+[.!?]*/g)?.map(part => part.trim()).filter(Boolean) ?? [text];
  const chunks = [];
  let current = "";

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) { chunks.push(current); current = ""; }
      chunks.push(...splitLongSentence(sentence, maxChars));
      continue;
    }
    const combined = current ? `${current} ${sentence}` : sentence;
    if (combined.length <= maxChars) {
      current = combined;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function splitLongSentence(sentence, maxChars) {
  const words = sentence.split(" ");
  const out = [];
  let current = "";
  for (const word of words) {
    const combined = current ? `${current} ${word}` : word;
    if (combined.length <= maxChars) {
      current = combined;
    } else {
      if (current) out.push(current);
      current = word.slice(0, maxChars);
    }
  }
  if (current) out.push(current);
  return out;
}
