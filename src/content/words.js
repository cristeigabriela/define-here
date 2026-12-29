/** Finds the word under the pointer, and cleans up selected text. */

const MAX_PHRASE_WORDS = 5;
const MAX_PHRASE_LENGTH = 60;

// How much text around the pointer is searched. Some pages keep a whole book in one text node.
const REACH = 100;

const wordSegmenter = new Intl.Segmenter("en", { granularity: "word" });

/**
 * Finds the word a mouse event landed on.
 *
 * @param {MouseEvent} event
 * @returns {{word: string, range: Range} | null} null when the pointer wasn't on a word
 */
function wordAtPointer(event) {
  if (typeof document.caretPositionFromPoint !== "function") return null;
  const shadowRoots = event.composedPath().filter(node => node instanceof ShadowRoot);
  const caret = document.caretPositionFromPoint(event.clientX, event.clientY, { shadowRoots });
  const node = caret?.offsetNode;
  if (node?.nodeType !== Node.TEXT_NODE) return null;

  const start = Math.max(0, caret.offset - REACH);
  const nearby = node.data.slice(start, caret.offset + REACH);
  for (const { segment, index, isWordLike } of wordSegmenter.segment(nearby)) {
    const from = start + index;
    const to = from + segment.length;
    if (!isWordLike || caret.offset < from || caret.offset > to) continue;

    // Runs of underscores or stray punctuation can pass isWordLike yet clean down to empty.
    const word = cleanWord(segment);
    if (!word || isTooLong(word)) continue;

    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    // The caret snaps to the closest text, even from an empty margin, so check the word is really there.
    if (isOver(range, event)) return { word, range };
  }
  return null;
}

function isOver(range, { clientX, clientY }) {
  return [...range.getClientRects()].some(rect =>
    clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom);
}

/** Drops surrounding punctuation, invisible soft hyphens and curly apostrophes, which the dictionary doesn't match. */
function cleanWord(text) {
  return text
    .normalize("NFC")
    .replaceAll("\u00AD", "")
    .replaceAll("\u2019", "'")
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function isTooLong(phrase) {
  return phrase.length > MAX_PHRASE_LENGTH || phrase.split(" ").length > MAX_PHRASE_WORDS;
}
