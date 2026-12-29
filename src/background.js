/**
 * The service worker: owns the right-click entries, keyboard shortcut, API key, and network requests.
 *
 * Definitions come from the free dictionary, or from Merriam-Webster once the user has added a key.
 *
 * Chrome stops it when idle, so it keeps nothing in memory. Messages it takes from the content script:
 * - `{type: "look-up", word}` answers with a `LookupResult`
 * - `{type: "listen", audioUrl}` plays a pronunciation, and answers `{kind: "playing"}` or `{kind: "failed"}`
 * - `{type: "speak", text}` reads text aloud with Chrome TTS, and answers `{kind: "ended" | "stopped" | "failed"}`
 * - `{type: "stop-speaking"}` cancels any active Chrome TTS playback
 * - `{type: "open-page", dictionary, word}` opens the word's page on a dictionary's site, in a small window
 * - `{type: "open-settings"}`
 */

import { lookUpFree } from "./free-dictionary.js";
import { isAllowedAudioUrl, lookUp } from "./merriam-webster.js";
import { lookUpPortuguese, portuguesePage } from "./portuguese-dictionary.js";
import { pickSpeechVoice, splitSpeechChunks } from "./speech.js";

const DEFINE_WORD = "define-word";
const DEFINE_SELECTION = "define-selection";
const SOUND_PAGE = "src/sound/sound.html";
const PAGES = ["http://*/*", "https://*/*"];

/** Where each dictionary's site keeps a word. */
const PAGE_URLS = {
  "wiktionary-pt": portuguesePage,
  "merriam-webster": word => `https://www.merriam-webster.com/dictionary/${encodeURIComponent(word)}`,
  "cambridge": word => {
    const slug = word.toLowerCase().replaceAll(" ", "-");
    return `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(slug)}`;
  },
};

function lockKeyStorage() {
  // The key stays out of reach of content scripts, which share a process with the page.
  chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
}

lockKeyStorage();
chrome.runtime.onStartup.addListener(lockKeyStorage);

chrome.runtime.onInstalled.addListener(async () => {
  lockKeyStorage();
  await chrome.contextMenus.removeAll();
  // Two entries because Chrome can only name the word when it's selected.
  chrome.contextMenus.create({
    id: DEFINE_WORD, title: "Define word", contexts: ["page", "link"], documentUrlPatterns: PAGES,
  });
  chrome.contextMenus.create({
    id: DEFINE_SELECTION, title: "Define \"%s\"", contexts: ["selection"], documentUrlPatterns: PAGES,
  });
  await startInOpenTabs();
});

/** Chrome only adds content scripts to pages loaded from now on, so tabs that were already open need them added. */
async function startInOpenTabs() {
  const files = chrome.runtime.getManifest().content_scripts[0].js;
  const tabs = await chrome.tabs.query({ url: PAGES });
  // Some tabs refuse, such as sleeping ones and the Chrome Web Store. The rest should still get theirs.
  await Promise.allSettled(tabs.map(async tab => {
    if (await isRunningIn(tab)) return;
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files });
  }));
}

/** A page loaded after install already has the scripts; injecting them again throws redeclaration errors. */
function isRunningIn(tab) {
  return chrome.tabs.sendMessage(tab.id, { type: "are-you-there" }, { frameId: 0 })
    .then(alive => alive === true, () => false);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  const selectedText = info.menuItemId === DEFINE_SELECTION ? (info.selectionText ?? "") : "";
  await triggerInTab(tab.id, { type: "define", selectedText }, info.frameId);
});

chrome.commands.onCommand.addListener(async command => {
  if (command !== DEFINE_SELECTION) return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) return;
  await triggerInTab(tab.id, { type: "define-command" }, 0);
});

async function triggerInTab(tabId, payload, frameId) {
  try {
    await chrome.tabs.sendMessage(tabId, payload, { frameId });
  } catch {
    // The few pages `startInOpenTabs` couldn't reach have no content script until they're reloaded.
    await chrome.action.setBadgeText({ tabId, text: "↻" });
    await chrome.action.setTitle({ tabId, title: "Reload this page to use Define Here" });
  }
}

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (!message || typeof message.type !== "string") return;

  switch (message.type) {
    case "look-up":
      if (typeof message.word !== "string" || !message.word.trim()) {
        reply({ kind: "not-found" });
        return;
      }
      lookupDefinition(message.word, message.language)
        .catch(() => ({ kind: "unavailable" }))
        .then(reply);
      // Keeps the reply channel open until the lookup answers.
      return true;
    case "listen":
      playSound(message.audioUrl).then(reply, () => reply({ kind: "failed" }));
      return true;
    case "speak":
      speakText(message.text, message.language).then(reply, () => reply({ kind: "failed" }));
      return true;
    case "stop-speaking":
      chrome.tts.stop();
      reply({ kind: "stopped" });
      break;
    case "open-page":
      if (typeof message.dictionary === "string"
        && Object.hasOwn(PAGE_URLS, message.dictionary)
        && typeof message.word === "string"
        && message.word.trim()) {
        chrome.windows.create({
          url: PAGE_URLS[message.dictionary](message.word), type: "popup", width: 560, height: 760,
        });
      }
      break;
    case "open-settings":
      chrome.runtime.openOptionsPage();
      break;
  }
});

async function lookupDefinition(word, language) {
  if (language === "pt") {
    return lookUpPortuguese(word, (html, word, responseUrl) =>
      sendOffscreen({ type: "parse-portuguese", html, word, responseUrl }));
  }
  const { key } = await chrome.storage.local.get("key");
  return key ? lookUp(word, key) : lookUpFree(word);
}

/** Holds the shared document's setup promise while Chrome is starting it. */
let openingOffscreenPage = null;

async function openOffscreenPage() {
  const open = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  if (open.length > 0) return;

  await chrome.offscreen.createDocument({
    url: SOUND_PAGE,
    reasons: ["AUDIO_PLAYBACK", "DOM_PARSER"],
    justification: "Plays a pronunciation or extracts definitions from Portuguese Wiktionary.",
  });
}

async function playSound(audioUrl) {
  // The address arrives from a web page's process, so it only gets to pick Merriam-Webster's own recordings.
  if (!isAllowedAudioUrl(audioUrl)) return { kind: "failed" };
  return sendOffscreen({ type: "play-sound", url: audioUrl });
}

async function sendOffscreen(message) {
  const ensurePage = () => openingOffscreenPage ??= openOffscreenPage().finally(() => { openingOffscreenPage = null; });
  await ensurePage();
  try {
    return await chrome.runtime.sendMessage(message);
  } catch {
    // Chrome closes an idle audio offscreen document after 30 s, which can race with a click.
    await ensurePage();
    return chrome.runtime.sendMessage(message);
  }
}

async function speakText(rawText, language) {
  const chunks = splitSpeechChunks(rawText);
  if (chunks.length === 0) return { kind: "failed" };

  const voices = await chrome.tts.getVoices().catch(() => []);
  const voice = pickSpeechVoice(voices, language);
  const firstAttempt = await speakChunks(chunks, voice);
  if (firstAttempt.kind === "failed" && voice.voiceName) {
    return speakChunks(chunks, { lang: voice.lang });
  }
  return firstAttempt;
}

function speakChunks(chunks, voice) {
  return new Promise(resolve => {
    let settled = false;
    const finish = kind => {
      if (settled) return;
      settled = true;
      resolve({ kind });
    };

    const lastIndex = chunks.length - 1;
    for (let i = 0; i < chunks.length; i++) {
      const options = {
        ...voice,
        enqueue: i > 0,
        onEvent: event => {
          if (event.type === "error") {
            chrome.tts.stop();
            finish("failed");
          } else if (event.type === "interrupted" || event.type === "cancelled") {
            finish("stopped");
          } else if (event.type === "end" && i === lastIndex) {
            finish("ended");
          }
        },
      };
      chrome.tts.speak(chunks[i], options, () => {
        if (chrome.runtime.lastError) finish("failed");
      });
    }
  });
}
