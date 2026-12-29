/** The settings page: saves the card theme preference and optional Merriam-Webster key. */

import { lookUp } from "../merriam-webster.js";

const THEME_LABELS = {
  "match-page": "Match page",
  "match-system": "Match system",
  "light": "Light",
  "dark": "Dark",
};

const themeGroup = document.getElementById("theme-group");
const themeStatus = document.getElementById("theme-status");
const form = document.getElementById("form");
const input = document.getElementById("key");
const save = document.getElementById("save");
const status = document.getElementById("status");
const language = document.getElementById("lookup-language");

const [{ theme: savedTheme, lookupLanguage }, { key: savedKey }] = await Promise.all([
  chrome.storage.sync.get(["theme", "lookupLanguage"]),
  chrome.storage.local.get("key"),
]);

const initialTheme = Object.hasOwn(THEME_LABELS, savedTheme) ? savedTheme : "match-page";
const initialRadio = themeGroup.querySelector(`input[value="${initialTheme}"]`);
if (initialRadio) initialRadio.checked = true;
input.value = savedKey ?? "";
language.value = lookupLanguage === "en" || lookupLanguage === "pt" ? lookupLanguage : "auto";
language.addEventListener("change", () => chrome.storage.sync.set({ lookupLanguage: language.value }));

themeGroup.addEventListener("change", async event => {
  const value = event.target?.value;
  if (!Object.hasOwn(THEME_LABELS, value)) return;
  await chrome.storage.sync.set({ theme: value });
  themeStatus.dataset.state = "good";
  themeStatus.textContent = `✓ Theme set to ${THEME_LABELS[value]}.`;
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  save.disabled = true;
  status.dataset.state = "";
  status.textContent = "Checking…";
  const outcome = await saveKey(input.value.trim());
  status.dataset.state = outcome.state;
  status.textContent = outcome.text;
  save.disabled = false;
});

/** @returns {Promise<{state: "good" | "warn" | "error", text: string}>} */
async function saveKey(key) {
  if (!key) {
    await chrome.storage.local.remove("key");
    return { state: "good", text: "✓ Key removed. Definitions come from Wiktionary." };
  }
  const { kind } = await lookUp("test", key);
  if (kind === "bad-key") {
    return {
      state: "error",
      text: "✕ Not saved: Merriam-Webster didn't accept this key for the Collegiate Dictionary.",
    };
  }

  await chrome.storage.local.set({ key });
  return kind === "unavailable"
    ? { state: "warn", text: "⚠ Saved, but Merriam-Webster couldn't be reached to check it." }
    : { state: "good", text: "✓ Saved. The key works." };
}
