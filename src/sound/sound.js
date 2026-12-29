/** A hidden page that plays pronunciations, because a page's security policy can block sound started on it. */

import { isAllowedAudioUrl } from "../merriam-webster.js";
import { readPortugueseEntry } from "../portuguese-dictionary.js";

/** Tracks the active clip so repeated clicks stop the previous playback instead of overlapping. */
let currentAudio = null;

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // Content scripts share a process with the page and must only reach this page through the service worker.
  if (sender.tab) return;
  if (message?.type === "parse-portuguese") {
    reply(readPortugueseEntry(message.html, message.word, message.responseUrl));
    return;
  }
  if (message?.type !== "play-sound") return;
  if (!isAllowedAudioUrl(message.url)) {
    reply({ kind: "failed" });
    return;
  }

  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
  }
  const clip = new Audio(message.url);
  currentAudio = clip;
  clip.play().then(() => reply({ kind: "playing" }), () => reply({ kind: "failed" }));
  // Keeps the reply channel open until playback starts.
  return true;
});
