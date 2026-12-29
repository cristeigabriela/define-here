import assert from "node:assert/strict";
import { test } from "node:test";

import { pickEnglishVoice, pickSpeechVoice, splitSpeechChunks } from "../src/speech.js";

test("pickEnglishVoice prefers Google US English over other voices", () => {
  const voice = pickEnglishVoice([
    { voiceName: "Microsoft David", lang: "en-US" },
    { voiceName: "Google UK English Female", lang: "en-GB" },
    { voiceName: "Google US English", lang: "en-US" },
  ]);
  assert.equal(voice, "Google US English");
});

test("pickEnglishVoice returns undefined when no Google English voice is installed", () => {
  const voice = pickEnglishVoice([
    { voiceName: "Microsoft David", lang: "en-US" },
    { voiceName: "Google Deutsch", lang: "de-DE" },
  ]);
  assert.equal(voice, undefined);
});

test("Portuguese lookup speech requests a Brazilian Portuguese voice", () => {
  assert.deepEqual(pickSpeechVoice([], "pt"), { lang: "pt-BR" }, "Chrome gets a Portuguese language even without a named voice");
});

test("splitSpeechChunks keeps short text as a single chunk", () => {
  assert.deepEqual(splitSpeechChunks("taxi."), ["taxi."]);
});

test("splitSpeechChunks breaks long text on sentence boundaries under the limit", () => {
  const text = "First sentence here. Second sentence here. Third sentence here.";
  const chunks = splitSpeechChunks(text, 45);
  assert.deepEqual(chunks, [
    "First sentence here. Second sentence here.",
    "Third sentence here.",
  ]);
});

test("splitSpeechChunks splits an oversized single sentence on word boundaries", () => {
  const chunks = splitSpeechChunks("alpha beta gamma delta epsilon", 16);
  assert.deepEqual(chunks, ["alpha beta gamma", "delta epsilon"]);
});
