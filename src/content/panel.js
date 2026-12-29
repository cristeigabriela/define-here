/** A small floating surface tied to a word. The Define pill and the card are both one of these. */

const GAP = 8;
const HOST_TAG = "define-here";

const PANEL_KIND = {
  BUTTON: "button",
  CARD: "card",
};

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Where a panel points. `rect` is asked again on every move, so the panel follows its word.
 *
 * @typedef {{rect: () => DOMRect, node: Node | null, offset?: number}} Anchor
 */

/** @returns {Anchor} */
function anchorToRange(range) {
  return { rect: () => range.getClientRects()[0] ?? new DOMRect(), node: range.startContainer, offset: range.startOffset };
}

/** For text boxes, whose selected text has no position a script can read. @returns {Anchor} */
function anchorToPoint({ x, y, node }) {
  return { rect: () => new DOMRect(x, y, 1, 1), node };
}

class Panel {
  /** Only one panel is open at a time. @type {Panel | null} */
  static current = null;

  #host = document.createElement(HOST_TAG);
  #root;
  #anchor;
  #kind;
  #theme = "light";
  #onThemeChange = null;
  #onClose = null;
  #listeners = new AbortController();
  #focusBefore = null;

  /**
   * @param {Anchor} anchor
   * @param {HTMLElement} surface - what the panel shows
   * @param {"button" | "card"} [kind]
   */
  constructor(anchor, surface, kind = PANEL_KIND.BUTTON) {
    this.#anchor = anchor;
    this.#kind = kind;
    this.#root = this.#host.attachShadow({ mode: "closed" });
    this.#root.adoptedStyleSheets = [panelStyles];
    this.#root.append(surface);
    this.#host.popover = "manual";
  }

  /** @returns {"light" | "dark"} */
  get theme() {
    return this.#theme;
  }

  /** Registers a callback fired when the panel's resolved theme flips while open. */
  onThemeChange(callback) {
    this.#onThemeChange = callback;
  }

  /** Registers a callback fired when the panel closes, e.g. to stop active speech. */
  onClose(callback) {
    this.#onClose = callback;
  }

  open() {
    // Non-HTML documents (e.g. raw XML/SVG) lack popover support.
    if (!document.documentElement || typeof this.#host.showPopover !== "function") return;

    Panel.current?.close();
    // Clean up any orphaned hosts left behind if the extension reloaded while a card was open.
    document.querySelectorAll(HOST_TAG).forEach(orphan => orphan.remove());
    Panel.current = this;

    this.#theme = resolveTheme(this.#anchor.node);
    this.#host.dataset.theme = this.#theme;

    // While a page's modal dialog is open, everything outside that dialog ignores clicks.
    const node = this.#anchor.node;
    const element = node instanceof Element ? node : node?.parentElement;
    (element?.closest("dialog:modal") ?? document.documentElement).append(this.#host);
    this.#host.showPopover();
    this.place();

    // What's inside can grow or shrink at any time, such as when an answer arrives.
    const resized = new ResizeObserver(() => this.place());
    resized.observe(this.#host);
    this.#listeners.signal.addEventListener("abort", () => resized.disconnect());

    const options = { capture: true, passive: true, signal: this.#listeners.signal };
    const follow = () => requestAnimationFrame(() => this.place());
    window.addEventListener("scroll", follow, options);
    window.addEventListener("resize", follow, options);
    window.addEventListener("pointerdown", event => {
      if (event.target !== this.#host) this.close();
    }, options);
    window.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        // Otherwise the same key press could also close a dialog on the page.
        event.preventDefault();
        event.stopImmediatePropagation();
        this.close();
        return;
      }
      if (event.key === "Tab" && this.#kind === PANEL_KIND.CARD) {
        this.#trapFocus(event);
      }
    }, { capture: true, signal: this.#listeners.signal });
    // Keys pressed in the panel aren't meant for the page's shortcuts.
    this.#host.addEventListener("keydown", event => event.stopPropagation());
  }

  /** Re-evaluates theme after a settings or OS theme change while the panel stays open. */
  refreshTheme() {
    if (Panel.current !== this) return;
    const next = resolveTheme(this.#anchor.node);
    if (next === this.#theme) return;
    this.#theme = next;
    this.#host.dataset.theme = next;
    this.#onThemeChange?.(next);
  }

  /** Moves focus into the panel, and gives it back to the page on close. */
  focus(target) {
    this.#focusBefore = document.activeElement;
    target.focus({ preventScroll: true });
  }

  /** Keeps Tab cycling inside the open modal card so focus doesn't drift behind it. */
  #trapFocus(event) {
    const focusables = [...this.#root.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables.at(-1);
    const active = this.#root.activeElement;
    if (event.shiftKey) {
      if (!active || active === first || !focusables.includes(active)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
    } else if (!active || active === last || !focusables.includes(active)) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  }

  /** Sits above the word, or below it when there's no room. Shrinks before covering the word, and closes when scrolled away. */
  place() {
    if (Panel.current !== this) return;
    const word = this.#anchor.rect();
    const outOfView = word.width === 0
      || word.bottom < 0 || word.top > innerHeight
      || word.right < 0 || word.left > innerWidth;
    if (outOfView) {
      this.close();
      return;
    }

    const spaceAbove = word.top - GAP * 2;
    const spaceBelow = innerHeight - word.bottom - GAP * 2;
    this.#host.style.removeProperty("--define-here-max-h");
    let { width, height } = this.#host.getBoundingClientRect();

    let placeAbove = height <= spaceAbove;
    if (!placeAbove && height > spaceBelow) {
      // Neither side fits at natural height: pick the roomier side and cap card height so it never covers the word.
      placeAbove = spaceAbove >= spaceBelow;
      const available = Math.max(140, Math.floor(placeAbove ? spaceAbove : spaceBelow));
      this.#host.style.setProperty("--define-here-max-h", `${available}px`);
      ({ width, height } = this.#host.getBoundingClientRect());
    }

    const furthestRight = document.documentElement.clientWidth - width - GAP;
    const x = Math.max(GAP, Math.min(word.left, furthestRight));
    const y = placeAbove
      ? Math.max(GAP, word.top - height - GAP)
      : Math.min(word.bottom + GAP, Math.max(GAP, innerHeight - height - GAP));
    this.#host.style.setProperty("--define-here-x", `${x}px`);
    this.#host.style.setProperty("--define-here-y", `${y}px`);
  }

  close() {
    if (Panel.current !== this) return;
    Panel.current = null;
    this.#listeners.abort();
    this.#onClose?.();
    const hadFocus = document.activeElement === this.#host;
    this.#host.remove();
    if (hadFocus && this.#focusBefore?.isConnected) this.#focusBefore.focus?.({ preventScroll: true });
  }
}
