/** Builds the definition card and fills it as answers come in. */

const ICONS = {
  book: "M8 4.2C6.4 3 4.4 2.7 2 2.8v9.6c2.4-.1 4.4.2 6 1.4 1.6-1.2 3.6-1.5 6-1.4V2.8c-2.4-.1-4.4.2-6 1.4zm0 0v9.6",
  close: "M4 4l8 8M12 4l-8 8",
  listen: "M2.5 6.2v3.6H5L8.5 13V3L5 6.2zM11 5.8a3 3 0 010 4.4M12.8 3.8a6 6 0 010 8.4",
  open: "M6.5 3H3v10h10V9.5M9.5 2.5h4v4M13.5 2.5L7.5 8.5",
  play: "M5 3.4l8 4.6-8 4.6z",
  stop: "M4.5 4.5h7v7h-7z",
};

const PAGE_NAMES = {
  "wiktionary-pt": "Wikcionário",
  "merriam-webster": "Merriam-Webster",
  "cambridge": "Cambridge",
};

/** Creates an element. Text always goes in as text, never as HTML. */
function make(tag, { onClick, ...properties } = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  if (onClick) element.addEventListener("click", onClick);
  element.append(...children);
  return element;
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

/**
 * Opens the card and looks the word up.
 *
 * @param {string} word
 * @param {Anchor} anchor
 * @param {"en" | "pt"} [initialLanguage] - keeps spelling suggestions in the selected dictionary
 */
async function openCard(word, anchor, initialLanguage) {
  const { titleGroup, headActions, body, panel, setFooter, announce } = openEmptyCard(word, anchor);
  const showLoading = () => {
    body.ariaBusy = "true";
    body.replaceChildren(...["", "", ""].map(() => make("div", { className: "bar", ariaHidden: "true" })));
    announce(`Looking up ${word}`);
  };
  showLoading();
  let language = initialLanguage ?? await lookupLanguage(anchor, word);
  if (Panel.current !== panel) return;

  const speech = createSpeechController(panel, announce, () => language);
  const pronounce = makePronounceButton(word, "", speech);
  const reading = make("span", { className: "reading" });
  const selectLanguage = make("select", { className: "card-language", ariaLabel: "Dictionary language" },
    make("option", { value: "en", textContent: "EN", ariaLabel: "English" }),
    make("option", { value: "pt", textContent: "PT", ariaLabel: "Portuguese" }));
  selectLanguage.value = language;
  headActions.prepend(selectLanguage, reading);
  titleGroup.append(pronounce.element);
  let lookup = 0;

  async function load(selected) {
    const request = ++lookup;
    language = selected;
    titleGroup.firstElementChild.lang = language;
    pronounce.setAudioUrl("");
    reading.replaceChildren();
    panel.onThemeChange(null);
    setFooter(...pageButtons(word, language));
    showLoading();

    const result = await ask({ type: "look-up", word, language: selected });
    // A late answer must not replace the results of a newer language choice.
    if (Panel.current !== panel || request !== lookup) return;

    body.ariaBusy = "false";
    const primaryAudioUrl = result.kind === "entries" ? (result.entries[0]?.audioUrl ?? "") : "";
    pronounce.setAudioUrl(primaryAudioUrl);
    if (result.kind === "entries") reading.append(makeReadAllButton(buildSpeechText(word, result.entries), speech));
    body.replaceChildren(...describe(result, word, other => openCard(other, anchor, selected), announce, primaryAudioUrl));
    body.querySelectorAll(".entry").forEach(entry => { entry.lang = selected; });
    announce(statusSummary(result, word));

    if (result.source?.name === "merriam-webster") {
      const credit = merriamWebsterCredit(word, panel.theme);
      panel.onThemeChange(nextTheme => credit.updateLogo(nextTheme));
      setFooter(credit.element, pageButton("cambridge", word));
    }
  }

  selectLanguage.addEventListener("change", () => {
    speech.stop();
    load(selectLanguage.value);
  });
  await load(language);
}

/** Opens a card that only says something, for when there's no word to look up. */
function openNotice(title, text, anchor) {
  const { body, announce } = openEmptyCard(title, anchor);
  body.append(make("p", { textContent: text }));
  announce(`${title}. ${text}`);
}

function openEmptyCard(title, anchor) {
  const heading = make("h2", { id: "dh-title", className: "word", textContent: title });
  const titleGroup = make("div", { className: "title-group" }, heading);
  const closeButton = make("button", {
    className: "icon close",
    title: "Close (Esc)",
    ariaLabel: "Close",
    onClick: () => panel.close(),
  }, icon("close"));
  const headActions = make("div", { className: "head-actions" }, closeButton);
  const body = make("div", { className: "body" });
  const foot = make("div", { className: "foot" });
  const status = make("p", { className: "sr-only", role: "status", ariaLive: "polite" });
  const card = make("section", {
    className: "surface card",
    lang: "en",
    role: "dialog",
    ariaModal: "true",
    tabIndex: -1,
  },
  make("header", { className: "head" }, titleGroup, headActions),
  body,
  status);
  card.setAttribute("aria-labelledby", "dh-title");

  const panel = new Panel(anchor, card, PANEL_KIND.CARD);
  panel.open();
  panel.focus(card);

  const setFooter = (...content) => {
    foot.replaceChildren(...content);
    card.append(foot);
  };
  const announce = text => { status.textContent = text; };
  return { titleGroup, headActions, body, panel, setFooter, announce };
}

/** Coordinates TTS across the pronounce and read-card buttons so only one speaks at a time and closing stops it. */
function createSpeechController(panel, announce, getLanguage) {
  let activeReset = null;
  let speaking = false;
  let turn = 0;

  const stop = async () => {
    turn++;
    activeReset?.();
    activeReset = null;
    if (!speaking) return;
    speaking = false;
    await ask({ type: "stop-speaking" });
  };

  panel.onClose(() => {
    turn++;
    if (!speaking) return;
    speaking = false;
    activeReset?.();
    activeReset = null;
    ask({ type: "stop-speaking" });
  });

  const speak = async (text, onStart, onEnd) => {
    const wasSame = activeReset === onEnd;
    await stop();
    if (wasSame) return;

    const myTurn = ++turn;
    speaking = true;
    activeReset = onEnd;
    onStart();

    const result = await ask({ type: "speak", text, language: getLanguage() });
    if (myTurn === turn) {
      speaking = false;
      activeReset = null;
      onEnd();
      if (result.kind === "failed") announce("Speech unavailable");
      else if (result.kind === "outdated") announce("Reload page to use read aloud");
    }
  };

  return { speak, stop };
}

/** Speaker button right next to the headword: prefers Merriam-Webster's real recording, else Chrome's built-in voice. */
function makePronounceButton(word, initialAudioUrl, speech) {
  let audioUrl = typeof initialAudioUrl === "function" ? initialAudioUrl() : initialAudioUrl;
  const button = make("button", {
    className: "listen pronounce",
    title: "Pronounce word",
    ariaLabel: `Pronounce ${word}`,
    ariaPressed: "false",
  }, icon("listen"));

  const setIdle = () => {
    button.setAttribute("aria-pressed", "false");
    button.title = "Pronounce word";
    button.setAttribute("aria-label", `Pronounce ${word}`);
  };
  const setActive = () => {
    button.setAttribute("aria-pressed", "true");
    button.title = "Stop pronunciation";
    button.setAttribute("aria-label", "Stop pronunciation");
  };

  button.addEventListener("click", async () => {
    if (audioUrl) {
      await speech.stop();
      const result = await ask({ type: "listen", audioUrl });
      if (result.kind === "playing") return;
    }
    await speech.speak(word, setActive, setIdle);
  });

  return {
    element: button,
    setAudioUrl: next => { audioUrl = next; },
  };
}

/** Header button beside Close that reads the whole definition card aloud and toggles to Stop while speaking. */
function makeReadAllButton(text, speech) {
  const button = make("button", {
    className: "icon read-all",
    title: "Read card aloud",
    ariaLabel: "Read card aloud",
    ariaPressed: "false",
  }, icon("play"));

  const setIdle = () => {
    button.setAttribute("aria-pressed", "false");
    button.title = "Read card aloud";
    button.setAttribute("aria-label", "Read card aloud");
    button.replaceChildren(icon("play"));
  };
  const setActive = () => {
    button.setAttribute("aria-pressed", "true");
    button.title = "Stop reading";
    button.setAttribute("aria-label", "Stop reading");
    button.replaceChildren(icon("stop"));
  };

  button.addEventListener("click", () => speech.speak(text, setActive, setIdle));
  return button;
}

/** Turns a word and its entries into clean prose sentences for text-to-speech. */
function buildSpeechText(word, entries) {
  const parts = [ensureSentence(word)];
  const lowerWord = word.toLowerCase();

  for (const entry of entries) {
    const plainHeadword = (entry.headword ?? "").replaceAll("·", "");
    const lead = [];
    if (plainHeadword && plainHeadword.toLowerCase() !== lowerWord) lead.push(plainHeadword);
    if (entry.partOfSpeech) lead.push(entry.partOfSpeech);
    if (lead.length > 0) parts.push(`${lead.join(", ")}:`);

    for (const definition of entry.definitions) {
      if (definition) parts.push(ensureSentence(definition));
    }
  }
  return parts.join(" ");
}

function ensureSentence(text) {
  const trimmed = text.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function statusSummary(result, word) {
  switch (result.kind) {
    case "entries": {
      const count = result.entries.reduce((total, entry) => total + entry.definitions.length, 0);
      return `${count} ${count === 1 ? "definition" : "definitions"} for ${word}`;
    }
    case "suggestions":
      return `No entry for ${word}. ${result.suggestions.length} suggestions available.`;
    case "not-found":
      return `No definition found for ${word}.`;
    case "bad-key":
      return "Merriam-Webster did not accept your key.";
    case "outdated":
      return "Define Here was updated. Reload this page to keep using it here.";
    default:
      return "Could not reach the dictionary.";
  }
}

/** Says what a lookup found, in words. */
function describe(result, word, openWord, announce, primaryAudioUrl) {
  switch (result.kind) {
    case "entries":
      return [
        ...result.entries.map(entry => describeEntry(entry, word, announce, primaryAudioUrl)),
        ...(result.source.name === "wiktionary" ? [wiktionaryCredit(result.source)] : []),
      ];
    case "suggestions":
      return [
        make("p", { textContent: "No entry for that spelling. Did you mean:" }),
        make("div", { className: "choices" }, ...result.suggestions.map(suggestion =>
          make("button", { className: "choice", textContent: suggestion, onClick: () => openWord(suggestion) }))),
      ];
    case "not-found":
      return [make("p", { textContent: "No definition found here. These dictionaries may have it:" })];
    case "bad-key":
      return [
        make("p", { textContent: "Merriam-Webster didn't accept your key." }),
        settingsButton("Check key"),
      ];
    case "outdated":
      return [make("p", { textContent: "Define Here was updated. Reload this page to keep using it here." })];
    default:
      return [make("p", { textContent: "Couldn't reach the dictionary. Try again in a moment, or open one of these:" })];
  }
}

function describeEntry(entry, word, announce, skipAudioUrl) {
  const about = make("div", { className: "about" });
  // The card's title already says it, unless this is another form of the word, or shows its syllables.
  if (entry.headword.toLowerCase() !== word.toLowerCase()) {
    about.append(headwordNode(entry.headword));
  }
  if (entry.partOfSpeech) {
    about.append(make("span", { className: "pos", textContent: entry.partOfSpeech }));
  }
  if (entry.pronunciation) {
    const phonetic = make("span", { className: "phonetic", textContent: entry.pronunciation });
    if (/^\/.*\/$/.test(entry.pronunciation)) phonetic.lang = "en-fonipa";
    about.append(phonetic);
  }
  // Only show a per-entry speaker when a secondary entry has its own distinct recording.
  if (entry.audioUrl && entry.audioUrl !== skipAudioUrl) about.append(...listenControls(entry, announce));
  about.append(...entry.labels.map(label => make("span", { className: "label", textContent: label })));

  return make("div", { className: "entry" }, about,
    make("ol", {}, ...entry.definitions.map(definition => make("li", { textContent: definition }))));
}

/** Keeps Merriam-Webster middle dots visual so screen readers pronounce the word naturally. */
function headwordNode(headword) {
  if (!headword.includes("·")) return make("span", { className: "headword", textContent: headword });
  return make("span", { className: "headword" },
    make("span", { ariaHidden: "true", textContent: headword }),
    make("span", { className: "sr-only", textContent: headword.replaceAll("·", "") }));
}

function listenControls({ audioUrl, headword }, announce) {
  const plainWord = headword.replaceAll("·", "");
  const note = make("span", { className: "audio-note", hidden: true });
  const button = make("button", {
    className: "listen",
    title: "Listen",
    ariaLabel: `Listen to ${plainWord}`,
  }, icon("listen"));

  button.addEventListener("click", async () => {
    const result = await ask({ type: "listen", audioUrl });
    if (result.kind === "playing") return;
    // Keep the button in the DOM so keyboard focus doesn't drop to document.body.
    button.disabled = true;
    const message = result.kind === "outdated" ? "Reload page to play audio" : "Audio unavailable";
    button.title = message;
    button.setAttribute("aria-label", message);
    note.textContent = `(${message.toLowerCase()})`;
    note.hidden = false;
    announce(message);
  });
  return [button, note];
}

/** Merriam-Webster requires its logo, at 50 px or more, wherever its content is shown. */
function merriamWebsterCredit(word, theme) {
  const logoSrc = nextTheme => chrome.runtime.getURL(`images/merriam-webster-${nextTheme}.png`);
  const img = make("img", { src: logoSrc(theme), alt: "Merriam-Webster", width: 50, height: 50 });
  const element = make("a", {
    className: "source",
    href: `https://www.merriam-webster.com/dictionary/${encodeURIComponent(word)}`,
    target: "_blank",
    rel: "noreferrer",
    title: "Open the full entry",
  },
  img,
  make("span", { textContent: "Merriam-Webster's Collegiate® Dictionary" }));

  return {
    element,
    updateLogo: nextTheme => { img.src = logoSrc(nextTheme); },
  };
}

/** Wiktionary's license asks for credit and a link. */
function wiktionaryCredit({ page, license }) {
  const text = license ? `From Wiktionary, ${license}` : "From Wiktionary";
  return make("p", { className: "credit" },
    make("a", { href: page, target: "_blank", rel: "noreferrer", textContent: text }));
}

function pageButtons(word, language) {
  const dictionaries = language === "pt" ? ["wiktionary-pt"] : ["merriam-webster", "cambridge"];
  return dictionaries.map(dictionary => pageButton(dictionary, word));
}

function pageButton(dictionary, word) {
  const name = PAGE_NAMES[dictionary];
  return make("button", {
    className: "page",
    title: `Open this word on ${name}'s site, in a small window`,
    onClick: () => ask({ type: "open-page", dictionary, word }),
  }, name, icon("open"));
}

function settingsButton(label) {
  return make("button", { className: "action", textContent: label, onClick: () => ask({ type: "open-settings" }) });
}

/** Sends a message to the service worker. */
async function ask(message) {
  if (!chrome.runtime?.id) return { kind: "outdated" };
  try {
    return (await chrome.runtime.sendMessage(message)) ?? { kind: "unavailable" };
  } catch {
    return chrome.runtime?.id ? { kind: "unavailable" } : { kind: "outdated" };
  }
}
