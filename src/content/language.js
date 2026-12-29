const MAX_LANGUAGE_CONTEXT = 600;

function supportedLanguage(tag) {
  const base = tag?.toLowerCase().split("-")[0];
  return base === "pt" || base === "en" ? base : undefined;
}

function languageElement(node) {
  return node instanceof Element ? node : node?.parentElement ?? node?.getRootNode()?.host;
}

/** Samples the nearest reading block, not neighboring comments or the rest of the page. */
function languageContext(anchor, word) {
  const start = languageElement(anchor.node);
  for (let block = start; block && block !== document.body && block !== document.documentElement;
    block = block.parentElement ?? block.getRootNode().host) {
    const display = getComputedStyle(block).display;
    if (display === "inline" || display === "contents") continue;
    if (block.matches("input, textarea")) break;
    const text = block.textContent.trim();
    if (text.length <= MAX_LANGUAGE_CONTEXT && text) return text;
    break;
  }
  if (anchor.node instanceof Text) {
    const start = Math.max(0, (anchor.offset ?? 0) - MAX_LANGUAGE_CONTEXT / 2);
    return anchor.node.data.slice(start, start + MAX_LANGUAGE_CONTEXT);
  }
  return word;
}

function languageFromDetection(detection, fallback) {
  const [first] = detection?.languages ?? [];
  // An unsupported or uncertain guess must not look like a confident English or Portuguese result.
  if (!detection?.isReliable || !first || first.percentage < 75) return fallback;
  return supportedLanguage(first?.language) ?? fallback;
}

async function lookupLanguage(anchor, word) {
  const start = languageElement(anchor.node);
  const fallback = supportedLanguage(start?.closest("[lang]")?.lang)
    ?? supportedLanguage(document.documentElement.lang) ?? "en";
  const { lookupLanguage: preference } = await chrome.storage.sync.get("lookupLanguage").catch(() => ({}));
  const chosen = supportedLanguage(preference);
  if (chosen) return chosen;

  const context = languageContext(anchor, word);
  // One word can belong to both languages, even when the detector returns a high score.
  if ((context.match(/\p{L}+/gu)?.length ?? 0) < 3) return fallback;
  const detection = await chrome.i18n?.detectLanguage?.(context).catch(() => null);
  return languageFromDetection(detection, fallback);
}
