/**
 * Picks light or dark theme for the panel by measuring the real page surface behind the word.
 *
 * User theme preference lives in chrome.storage.sync so chrome.storage.local stays locked to the MW key.
 */

const THEME_MODES = {
  MATCH_PAGE: "match-page",
  MATCH_SYSTEM: "match-system",
  LIGHT: "light",
  DARK: "dark",
};

const MAX_ANCESTOR_HOPS = 64;
const OPAQUE_ALPHA = 0.995;

// Perceptual mid-gray (#767676) sits near L = 0.181; values inside this band break ties with text contrast.
const DARK_LUMINANCE_MAX = 0.12;
const LIGHT_LUMINANCE_MIN = 0.28;
const MIN_READABLE_CONTRAST = 2.0;

const LIGHT_CANVAS = { r: 1, g: 1, b: 1, a: 1 };
const DARK_CANVAS = { r: 18 / 255, g: 18 / 255, b: 18 / 255, a: 1 };

/** Cached user preference, kept fresh via chrome.storage.onChanged. */
let preferredThemeMode = THEME_MODES.MATCH_PAGE;
let fallbackCanvasCtx = null;

if (typeof chrome !== "undefined" && chrome.storage?.sync) {
  chrome.storage.sync.get("theme").then(({ theme }) => {
    if (isValidThemeMode(theme)) preferredThemeMode = theme;
  }).catch(() => {});

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync" || !changes.theme) return;
    const next = changes.theme.newValue;
    preferredThemeMode = isValidThemeMode(next) ? next : THEME_MODES.MATCH_PAGE;
    if (typeof Panel !== "undefined") Panel.current?.refreshTheme();
  });
}

if (typeof matchMedia === "function") {
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (typeof Panel !== "undefined") Panel.current?.refreshTheme();
  });
}

function isValidThemeMode(value) {
  return Object.values(THEME_MODES).includes(value);
}

/** @returns {"light" | "dark"} */
function systemTheme() {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Resolves the panel theme ("light" or "dark") for the given anchor node.
 *
 * @param {Node | null} anchorNode
 * @param {string} [mode]
 * @returns {"light" | "dark"}
 */
function resolveTheme(anchorNode, mode = preferredThemeMode) {
  if (mode === THEME_MODES.LIGHT) return "light";
  if (mode === THEME_MODES.DARK) return "dark";
  if (mode === THEME_MODES.MATCH_SYSTEM) return systemTheme();

  const startElement = anchorNode instanceof Element ? anchorNode : anchorNode?.parentElement ?? document.body ?? document.documentElement;
  if (!startElement) return systemTheme();
  return detectPageTheme(startElement);
}

/**
 * Walks ancestors across Shadow DOM and same-origin iframes to composite the visible background behind an element.
 *
 * @param {Element} startElement
 * @returns {"light" | "dark"}
 */
function detectPageTheme(startElement) {
  const layers = [];
  let accumulatedAlpha = 0;
  let invertCount = 0;
  let hasBackgroundImage = false;
  let nearestColorScheme = "";
  let current = startElement;
  let hops = 0;

  const startView = startElement.ownerDocument?.defaultView ?? window;
  const startStyle = startView.getComputedStyle(startElement);
  const rawTextColor = parseColor(startStyle.color);

  while (current && hops < MAX_ANCESTOR_HOPS) {
    hops++;
    const view = current.ownerDocument?.defaultView ?? window;
    const style = view.getComputedStyle(current);

    if (hasInvertFilter(style.filter)) invertCount++;
    if (!nearestColorScheme && style.colorScheme && style.colorScheme !== "normal") {
      nearestColorScheme = style.colorScheme;
    }

    // Inline spans such as <mark> or <code> only tint one word and shouldn't flip the entire card.
    const isInline = style.display.startsWith("inline");
    if (!isInline && accumulatedAlpha < OPAQUE_ALPHA) {
      if (style.backgroundImage && style.backgroundImage !== "none") hasBackgroundImage = true;
      const bg = parseColor(style.backgroundColor);
      if (bg && bg.a > 0) {
        layers.push(bg);
        accumulatedAlpha = 1 - (1 - accumulatedAlpha) * (1 - bg.a);
      }
    }

    current = parentAcrossBoundaries(current);
  }

  const rootScheme = rootColorScheme(startElement.ownerDocument ?? document);
  const canvas = resolveColorScheme(rootScheme) === "dark" ? DARK_CANVAS : LIGHT_CANVAS;
  let surface = compositeLayers(layers, canvas);
  let textColor = rawTextColor;

  // Dark Reader Filter mode and similar tools invert the page in sRGB; mirror that before computing luminance.
  if (invertCount % 2 === 1) {
    surface = invertSrgb(surface);
    if (textColor) textColor = invertSrgb(textColor);
  }

  return classifySurface({
    backgroundLuminance: relativeLuminance(surface),
    textLuminance: textColor ? relativeLuminance(textColor) : null,
    hasBackgroundImage,
    nearestColorScheme: resolveColorScheme(nearestColorScheme || rootScheme),
    fallback: systemTheme(),
  });
}

function parentAcrossBoundaries(element) {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  if (root instanceof ShadowRoot && root.host) return root.host;
  try {
    return element.ownerDocument?.defaultView?.frameElement ?? null;
  } catch {
    // Cross-origin iframe: cannot inspect parent document.
    return null;
  }
}

function rootColorScheme(doc) {
  const root = doc?.documentElement;
  if (!root) return "";
  const view = doc.defaultView ?? window;
  const computed = view.getComputedStyle(root).colorScheme;
  if (computed && computed !== "normal") return computed;
  return doc.querySelector('meta[name="color-scheme"]')?.getAttribute("content") ?? "";
}

/** Interprets CSS `color-scheme` tokens ("dark", "light", "light dark", "only dark") into one polarity or "". */
function resolveColorScheme(value) {
  if (!value) return "";
  const tokens = value.toLowerCase().split(/\s+/);
  const allowsLight = tokens.includes("light");
  const allowsDark = tokens.includes("dark");
  if (allowsDark && !allowsLight) return "dark";
  if (allowsLight && !allowsDark) return "light";
  if (allowsLight && allowsDark) return systemTheme();
  return "";
}

function hasInvertFilter(filter) {
  if (!filter || filter === "none") return false;
  if (filter.includes("#dark-reader-filter")) return true;
  const match = filter.match(/invert\(\s*([0-9.]+)(%?)\s*\)/i);
  if (!match) return false;
  const amount = Number.parseFloat(match[1]);
  return match[2] === "%" ? amount >= 50 : amount >= 0.5;
}

/**
 * Classifies a sampled page surface as "light" or "dark", using text polarity when images or mid-tones are ambiguous.
 *
 * @param {{backgroundLuminance: number, textLuminance: number | null, hasBackgroundImage: boolean, nearestColorScheme: string, fallback: "light" | "dark"}} sample
 * @returns {"light" | "dark"}
 */
function classifySurface({ backgroundLuminance, textLuminance, hasBackgroundImage, nearestColorScheme, fallback }) {
  const unreadableBg = textLuminance !== null && contrastRatio(backgroundLuminance, textLuminance) < MIN_READABLE_CONTRAST;

  // When a photo, gradient, or canvas sits behind the text, foreground text brightness is the most reliable signal.
  if (hasBackgroundImage || unreadableBg) {
    if (textLuminance !== null) {
      if (textLuminance > 0.30) return "dark";
      if (textLuminance < 0.18) return "light";
    }
    return nearestColorScheme || fallback;
  }

  if (backgroundLuminance < DARK_LUMINANCE_MAX) return "dark";
  if (backgroundLuminance > LIGHT_LUMINANCE_MIN) return "light";

  // Mid-tone deadband: pick whichever surface polarity gives stronger contrast with the page's own text.
  if (textLuminance !== null) {
    const againstDark = contrastRatio(0.015, textLuminance);
    const againstLight = contrastRatio(1.0, textLuminance);
    if (Math.abs(againstDark - againstLight) > 1.0) return againstDark > againstLight ? "dark" : "light";
  }
  return nearestColorScheme || fallback;
}

/** Composites sRGB RGBA layers ordered front-to-back over an opaque backdrop. */
function compositeLayers(layers, backdrop) {
  let result = { ...backdrop };
  for (let i = layers.length - 1; i >= 0; i--) {
    const fg = layers[i];
    const alpha = clamp01(fg.a);
    result = {
      r: fg.r * alpha + result.r * (1 - alpha),
      g: fg.g * alpha + result.g * (1 - alpha),
      b: fg.b * alpha + result.b * (1 - alpha),
      a: 1,
    };
  }
  return result;
}

function invertSrgb({ r, g, b, a }) {
  return { r: 1 - r, g: 1 - g, b: 1 - b, a };
}

/** WCAG 2.x relative luminance from normalized sRGB channels [0..1]. */
function relativeLuminance({ r, g, b }) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function srgbToLinear(channel) {
  const c = clamp01(channel);
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(channel) {
  const c = clamp01(channel);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * (c ** (1 / 2.4)) - 0.055;
}

function contrastRatio(lumA, lumB) {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

/**
 * Parses computed CSS colors (rgb/rgba, color(srgb|srgb-linear|display-p3), oklab, lab) to normalized sRGB.
 *
 * Falls back to a lazy 1x1 OffscreenCanvas for exotic CSS Color 4 spaces such as oklch or color-mix.
 *
 * @param {string} raw
 * @returns {{r: number, g: number, b: number, a: number} | null}
 */
function parseColor(raw) {
  if (typeof raw !== "string") return null;
  const text = raw.trim().toLowerCase();
  if (!text || text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };

  // Classic rgb()/rgba() with either comma or space/slash syntax.
  const rgbMatch = text.match(/^rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/);
  if (rgbMatch) {
    return {
      r: parseChannel(rgbMatch[1], 255),
      g: parseChannel(rgbMatch[2], 255),
      b: parseChannel(rgbMatch[3], 255),
      a: rgbMatch[4] === undefined ? 1 : parseAlpha(rgbMatch[4]),
    };
  }

  // CSS Color 4 color(srgb | srgb-linear | display-p3 r g b [/ a]).
  const spaceMatch = text.match(/^color\(\s*(srgb|srgb-linear|display-p3)\s+([-0-9.]+%?)\s+([-0-9.]+%?)\s+([-0-9.]+%?)(?:\s*\/\s*([0-9.]+%?))?\s*\)$/);
  if (spaceMatch) {
    const [, space, c1, c2, c3, alpha] = spaceMatch;
    const x = parseChannel(c1, 1);
    const y = parseChannel(c2, 1);
    const z = parseChannel(c3, 1);
    const a = alpha === undefined ? 1 : parseAlpha(alpha);
    if (space === "srgb") return { r: clamp01(x), g: clamp01(y), b: clamp01(z), a };
    if (space === "srgb-linear") return { r: linearToSrgb(x), g: linearToSrgb(y), b: linearToSrgb(z), a };
    // Display P3 linear -> XYZ -> sRGB linear (CSS Color 4 matrices).
    const lr = srgbToLinear(x);
    const lg = srgbToLinear(y);
    const lb = srgbToLinear(z);
    return {
      r: linearToSrgb(1.2249401 * lr - 0.2249404 * lg + 0.0 * lb),
      g: linearToSrgb(-0.0420569 * lr + 1.0420571 * lg + 0.0 * lb),
      b: linearToSrgb(-0.0196376 * lr - 0.0786361 * lg + 1.0982735 * lb),
      a,
    };
  }

  // CSS Color 4 oklab(L a b [/ alpha]).
  const oklabMatch = text.match(/^oklab\(\s*([-0-9.]+%?)\s+([-0-9.]+)\s+([-0-9.]+)(?:\s*\/\s*([0-9.]+%?))?\s*\)$/);
  if (oklabMatch) {
    const L = parseChannel(oklabMatch[1], 1);
    const oa = Number.parseFloat(oklabMatch[2]);
    const ob = Number.parseFloat(oklabMatch[3]);
    const a = oklabMatch[4] === undefined ? 1 : parseAlpha(oklabMatch[4]);
    const l = (L + 0.3963377774 * oa + 0.2158037573 * ob) ** 3;
    const m = (L - 0.1055613458 * oa - 0.0638541728 * ob) ** 3;
    const s = (L - 0.0894841775 * oa - 1.2914855480 * ob) ** 3;
    return {
      r: linearToSrgb(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
      a,
    };
  }

  // Fallback to 1x1 OffscreenCanvas in browser contexts for oklch/lab/etc.
  return parseColorWithCanvas(text);
}

function parseChannel(token, max) {
  if (token.endsWith("%")) return Number.parseFloat(token) / 100;
  return Number.parseFloat(token) / max;
}

function parseAlpha(token) {
  return clamp01(token.endsWith("%") ? Number.parseFloat(token) / 100 : Number.parseFloat(token));
}

function parseColorWithCanvas(cssColor) {
  if (typeof OffscreenCanvas === "undefined") return null;
  try {
    if (!fallbackCanvasCtx) {
      const canvas = new OffscreenCanvas(1, 1);
      fallbackCanvasCtx = canvas.getContext("2d", { willReadFrequently: true });
    }
    fallbackCanvasCtx.clearRect(0, 0, 1, 1);
    fallbackCanvasCtx.fillStyle = "rgba(0, 0, 0, 0)";
    fallbackCanvasCtx.fillStyle = cssColor;
    fallbackCanvasCtx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = fallbackCanvasCtx.getImageData(0, 0, 1, 1).data;
    return { r: r / 255, g: g / 255, b: b / 255, a: a / 255 };
  } catch {
    return null;
  }
}
