/** The three ways in: right-click menu, double-click pill, and the keyboard shortcut. */

/** What the last right-click landed on. The context menu itself can't tell. */
let rightClick = { found: null, point: { x: 0, y: 0, node: null } };

window.addEventListener("contextmenu", event => {
  rightClick = {
    found: wordAtPointer(event),
    point: { x: event.clientX, y: event.clientY, node: event.target },
  };
}, { capture: true, passive: true });

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.type === "are-you-there") {
    reply(true);
    return;
  }
  if (message?.type === "define") {
    if (message.selectedText) defineSelection(message.selectedText);
    else defineRightClickedWord();
    reply(true);
    return;
  }
  if (message?.type === "define-command") {
    defineFromShortcut();
    reply(true);
  }
});

function defineSelection(selectedText, fallbackAnchor) {
  const selection = getSelection();
  const hasPosition = selection.rangeCount > 0 && selection.getRangeAt(0).getClientRects().length > 0;
  const anchor = hasPosition
    ? anchorToRange(selection.getRangeAt(0).cloneRange())
    : (fallbackAnchor ?? anchorToPoint(rightClick.point));

  const phrase = cleanWord(selectedText);
  if (!phrase) openNotice("No word there", "Select a word to define it.", anchor);
  else if (isTooLong(phrase)) openNotice("That's a lot of text", "Select one word or a short phrase.", anchor);
  else openCard(phrase, anchor);
}

function defineRightClickedWord() {
  const { found, point } = rightClick;
  if (!found) {
    openNotice("No word there", "Right-click directly on a word to define it.", anchorToPoint(point));
    return;
  }
  // A dynamic page may replace the text node between contextmenu and clicking Define.
  if (!found.range.startContainer.isConnected) {
    openCard(found.word, anchorToPoint(point));
    return;
  }
  // Shows which word the card is about.
  getSelection().setBaseAndExtent(
    found.range.startContainer, found.range.startOffset, found.range.endContainer, found.range.endOffset);
  openCard(found.word, anchorToRange(found.range));
}

function defineFromShortcut() {
  const active = document.activeElement;
  if (active && (active.matches?.("input, textarea")) && typeof active.selectionStart === "number") {
    const selected = active.value.slice(active.selectionStart, active.selectionEnd);
    const rect = active.getBoundingClientRect();
    const anchor = anchorToPoint({ x: rect.left + Math.min(rect.width / 2, 120), y: rect.top + 12, node: active });
    if (selected.trim()) {
      defineSelection(selected, anchor);
    } else {
      openNotice("Nothing selected", "Select a word or short phrase, then press Alt+Shift+D.", anchor);
    }
    return;
  }

  const selection = getSelection();
  const text = selection.toString();
  if (text.trim()) {
    defineSelection(text);
    return;
  }
  const anchor = anchorToPoint({ x: Math.round(innerWidth / 2) - 160, y: Math.round(innerHeight / 3), node: document.body });
  openNotice("Nothing selected", "Select a word or short phrase, then press Alt+Shift+D.", anchor);
}

window.addEventListener("dblclick", event => {
  // After an update, the old version's scripts stay in the page beside the new ones, but lose their id.
  if (!chrome.runtime?.id) return;
  if (event.target?.localName === HOST_TAG) return;
  // While typing, a double-click is for editing. Apps that consume the click leave nothing selected.
  if (event.button !== 0 || isEditable(event.composedPath()[0]) || getSelection().isCollapsed) return;
  const found = wordAtPointer(event);
  if (found) offerDefinition(found);
}, { passive: true });

function isEditable(element) {
  return Boolean(element?.isContentEditable || element?.matches?.("input, textarea, select"));
}

function offerDefinition({ word, range }) {
  const anchor = anchorToRange(range);
  const button = make("button", {
    className: "surface define",
    lang: "en",
    ariaLabel: `Define ${word}`,
    onClick: () => openCard(word, anchor),
  }, icon("book"), "Define");
  // A press would otherwise clear the selection.
  button.addEventListener("mousedown", event => event.preventDefault());
  new Panel(anchor, button, PANEL_KIND.BUTTON).open();
}
