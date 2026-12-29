# <img src="icons/32.png" width="32" height="32" align="absmiddle" alt=""> Define Here

**Look up words without leaving the page you're reading.** Define Here opens a small dictionary card next to the word. No account or API key needed.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/card-dark.png">
  <img src="docs/images/card-light.png" width="397" alt="Define Here card above the selected word ‘test’, with a pronunciation button beside the word and a read-aloud button beside Close.">
</picture>

## Install

Requires Chrome 128 or newer. No build step.

1. Download this repository from **Code → Download ZIP** and unzip it, or clone it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains [`manifest.json`](manifest.json).

> [!NOTE]
> If Define Here doesn't respond on an already-open tab, refresh the page. Chrome doesn't let extensions run on browser settings pages or the Chrome Web Store.

## Use it

| To… | Do this |
|---|---|
| Define a word | Right-click it and choose **Define word**, or double-click it and click **Define**. |
| Define a selection | Select a word or short phrase and press <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>D</kbd>, or right-click the selection and choose **Define**. |
| Hear the word | Click the speaker beside the word. |
| Hear the definitions | Click **Play** beside the close button. Click **Stop** or close the card to stop reading. |

**The card matches the page by default.** Click the toolbar icon to open Settings and choose **Match page**, **Match system**, **Light**, or **Dark**. To change the keyboard shortcut, open `chrome://extensions/shortcuts`.

## Dictionary sources

**English and Portuguese.** Define Here uses the language of the text around the word, including individual comments on mixed-language pages. Switch the dictionary from the **EN / PT** control on the card, or set a default in Settings.

**English** definitions come from Wiktionary through [Free Dictionary API](https://dictionaryapi.dev/). The card links to the Wiktionary entry, and the footer opens the word on Merriam-Webster or Cambridge.

**Portuguese** definitions come from [Wikcionário](https://pt.wiktionary.org/). The card shows definitions in Portuguese and requests a Brazilian Portuguese voice for read-aloud.

**Merriam-Webster is optional.** [Register for a free Collegiate Dictionary key](https://dictionaryapi.com/register/index) and save it in Settings. Its definitions then replace Wiktionary's, and the speaker uses a recorded pronunciation when available. The free key is for noncommercial use and allows up to 1,000 queries per day.

## Privacy and permissions

**Define Here doesn't keep a lookup history.** Language detection runs in Chrome on your device. Only the word or phrase you look up goes to the selected dictionary provider, not the surrounding text.

The optional Merriam-Webster key is stored locally and sent only to Merriam-Webster. Chrome sync stores theme and language choices, not the key.

**Read-aloud may use an online voice.** When Chrome uses an online voice, it may send the text being spoken to the voice provider for speech synthesis. The extension requests speech only when you click an audio control.

<details>
<summary>What Chrome permissions are used for</summary>

| Permission | Why it is needed |
|---|---|
| Site access and `scripting` | Show the card on web pages, including tabs that were open before installation or reload. |
| `contextMenus` | Add **Define** to the right-click menu. |
| `storage` | Save the theme, lookup language, and optional dictionary key. |
| `tts` | Pronounce words and read definitions with Chrome's text-to-speech engine. |
| `offscreen` | Extract definitions from Portuguese Wiktionary and play Merriam-Webster recordings. |

</details>

## Development

The extension uses plain JavaScript with no framework or build dependencies. Run `npm test` from the project folder to run the unit tests.

- **[`src/content/`](src/content/):** Word selection, card layout, and page-adaptive themes.
- **[`src/background.js`](src/background.js):** Chrome menus, keyboard shortcuts, dictionary requests, and speech playback.
- **[`src/options/`](src/options/):** Theme and dictionary settings.
