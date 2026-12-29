/**
 * The look of the Define pill and the card. They live in a closed shadow root, so page styles don't reach inside.
 *
 * The host carries data-theme="light" or "dark", driving color-scheme and CSS light-dark() tokens atomically.
 * Light mode splits rose into blush fills (#fce8f1) + berry-rose text (#9e1f5c, 7.49:1 AAA); dark mode uses
 * true soft pink (#f4a8c8, 9.42:1 AAA on #1b1920). Interactive elements pair color with weight, borders, or underlines.
 */

const panelStyles = new CSSStyleSheet();
panelStyles.replaceSync(`
/* Page rules can still target the host element itself. \`!important\` in here beats \`!important\` out there. */
:host {
  all: initial !important;
  display: block !important;
  position: fixed !important;
  left: var(--define-here-x, 0) !important;
  top: var(--define-here-y, 0) !important;
  font-size: medium !important;
  z-index: 2147483647 !important;
}
:host([data-theme="light"]) { color-scheme: only light !important; }
:host([data-theme="dark"]) { color-scheme: only dark !important; }

.surface {
  --text: light-dark(#1b1821, #f3eff7);
  --muted: light-dark(#5b5468, #aca4b8);
  --line: light-dark(#e7e2ed, #322d3b);
  --back: light-dark(#ffffff, #1b1920);
  --soft: light-dark(#f5f2f8, #26232e);
  --accent: light-dark(#9e1f5c, #f4a8c8);
  --accent-soft: light-dark(#fce8f1, #382330);
  --accent-border: light-dark(#c4578a, #7d4563);
  --shadow-sm: light-dark(#1b182114, #00000059);
  --shadow-lg: light-dark(#1b182129, #00000080);

  box-sizing: border-box;
  color: var(--text);
  background: var(--back);
  border: 1px solid var(--line);
  box-shadow: 0 1px 2px var(--shadow-sm), 0 12px 30px -6px var(--shadow-lg);
  font: 0.875em/1.55 system-ui, -apple-system, sans-serif;
  text-align: left;
  animation: appear 110ms ease-out;
}
@keyframes appear { from { opacity: 0; transform: translateY(3px); } }
@media (prefers-reduced-motion: reduce) { .surface, .bar { animation: none !important; } }

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

button, a { font: inherit; color: inherit; cursor: pointer; }
button { border: 1px solid transparent; background: none; padding: 0; }
button:disabled { cursor: default; opacity: 0.55; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
svg { display: block; width: 1.1em; height: 1.1em; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }

.define {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.35em 0.8em 0.35em 0.65em;
  border-radius: 999px;
  border-color: var(--accent-border);
  font-weight: 600;
  font-size: 0.8125em;
  color: var(--accent);
}
.define:hover { background: var(--accent-soft); }

.card {
  width: min(336px, calc(100vw - 16px));
  max-height: var(--define-here-max-h, calc(100dvh - 16px));
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  overflow: hidden;
  outline: none;
}

.head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 0.25em;
  padding: 0.85em 0.65em 0.45em 1.1em;
}
.title-group {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.3em;
}
.word {
  flex: 0 1 auto;
  min-width: 0;
  margin: 0;
  font: 600 1.45em/1.2 Georgia, "Times New Roman", serif;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.head-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 0.15em;
}
.reading { display: contents; }
.card-language {
  color: var(--text);
  background: var(--back);
  border: 1px solid var(--muted);
  border-radius: 5px;
  font: 600 0.8em system-ui, sans-serif;
  padding: 0.2em;
  cursor: pointer;
}
.icon {
  flex: none;
  padding: 0.38em;
  border-radius: 8px;
  color: var(--muted);
}
.icon:hover { background: var(--soft); color: var(--text); }
.icon[aria-pressed="true"] {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent);
}

.body {
  flex: 1 1 auto;
  min-height: 0;
  max-height: min(250px, 42dvh);
  padding: 0.15em 1.1em 0.9em;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.body::-webkit-scrollbar { width: 6px; }
.body::-webkit-scrollbar-track { background: transparent; }
.body::-webkit-scrollbar-thumb { background: var(--line); border-radius: 999px; }
.body::-webkit-scrollbar-thumb:hover { background: var(--muted); }
.body::-webkit-scrollbar-button { display: none; }
.body p { margin: 0.5em 0 0; }

.entry + .entry { margin-top: 0.85em; padding-top: 0.75em; border-top: 1px solid var(--line); }
.about {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2em 0.55em;
  color: var(--muted);
  font-size: 0.9em;
}
.about .pos { font-family: Georgia, "Times New Roman", serif; font-style: italic; }
.about .headword { color: var(--text); font-weight: 600; }
.about .phonetic { letter-spacing: 0.01em; }
.about .audio-note { font-size: 0.9em; color: var(--muted); }

.listen {
  flex: none;
  padding: 0.3em;
  border-radius: 7px;
  color: var(--accent);
}
.listen:hover:not(:disabled) { background: var(--accent-soft); border-color: var(--accent-border); }
.listen[aria-pressed="true"] {
  background: var(--accent-soft);
  border-color: var(--accent-border);
}
.label {
  padding: 0.05em 0.45em;
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 0.82em;
  color: var(--muted);
}

ol { margin: 0.38em 0 0; padding: 0 0 0 1.35em; }
li { margin: 0.3em 0; }
li::marker { color: var(--muted); font-size: 0.85em; }

.body .credit { margin-top: 0.85em; font-size: 0.82em; color: var(--muted); }
.credit a { text-decoration: underline; text-underline-offset: 2px; }
.credit a:hover { color: var(--accent); }

.choices { display: flex; flex-wrap: wrap; gap: 0.4em; margin-top: 0.65em; }
.choice, .action {
  padding: 0.3em 0.7em;
  border-radius: 8px;
  border-color: var(--accent-border);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
  font-size: 0.9em;
}
.choice:hover, .action:hover { text-decoration: underline; text-underline-offset: 2px; }
.action { margin-top: 0.7em; }

.bar {
  height: 0.72em;
  margin: 0.65em 0;
  border-radius: 6px;
  background: var(--soft);
  animation: pulse 1.1s ease-in-out infinite alternate;
}
.bar:nth-child(2) { width: 84%; }
.bar:nth-child(3) { width: 58%; }
@keyframes pulse { to { opacity: 0.45; } }

.foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6em;
  padding: 0.55em 0.75em 0.55em 0.75em;
  border-top: 1px solid var(--line);
  font-size: 0.84em;
}
.source {
  display: flex;
  align-items: center;
  gap: 0.6em;
  padding-left: 0.25em;
  color: var(--muted);
  text-decoration: none;
  line-height: 1.3;
}
.source:hover { color: var(--text); text-decoration: underline; text-underline-offset: 2px; }
/* Merriam-Webster branding requires the logo at 50px or larger; pin px so em scaling never shrinks it. */
.source img { display: block; width: 50px; height: 50px; flex: none; }

.page {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.35em;
  padding: 0.32em 0.62em;
  border-radius: 8px;
  color: var(--accent);
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 2px;
}
.page:hover {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  text-decoration-color: currentColor;
}
.page svg { width: 0.95em; height: 0.95em; }

@media (forced-colors: active) {
  .surface { border: 1px solid CanvasText; box-shadow: none; }
  .define, .choice, .action, .page, .listen, .icon { border-color: ButtonBorder; }
  .define:hover, .choice:hover, .action:hover, .page:hover, .listen:hover:not(:disabled), .icon:hover,
  .icon[aria-pressed="true"], .listen[aria-pressed="true"] {
    background: Highlight;
    color: HighlightText;
    forced-color-adjust: none;
  }
  .bar { border: 1px solid GrayText; background: Canvas; }
}
`);
