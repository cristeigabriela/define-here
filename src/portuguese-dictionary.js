/** Reads Portuguese Wiktionary entries from Wikimedia's rendered-page API. */
const SITE = "https://pt.wiktionary.org";
const WORD_CLASSES = /^(substantivo|verbo|adjetivo|advérbio|interjeição|pronome|preposição|conjunção|artigo|numeral|partícula|locução(?:\s+.+)?|expressão)(?:\s+\d+)?$/iu;

export function portuguesePage(word) {
  return `${SITE}/wiki/${encodeURIComponent(word.replaceAll(" ", "_"))}#Português`;
}

export async function lookUpPortuguese(word, parse) {
  const title = encodeURIComponent(word.replaceAll(" ", "_"));
  const response = await fetch(`${SITE}/w/rest.php/v1/page/${title}/html`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return { kind: "not-found" };
  if (!response.ok) return { kind: "unavailable" };
  return parse(await response.text(), word, response.url);
}

export function readPortugueseEntry(html, word, responseUrl) {
  // A template parses into an inert document. Never attach Wikimedia's markup or copy its links into the card.
  const template = document.createElement("template");
  template.innerHTML = html;
  const section = template.content.querySelector('section > :is(h1,h2)[id="Português"]')?.parentElement;
  if (!section) return { kind: "not-found" };

  // The language section contains one child section per heading. Only word classes carry definitions.
  const entries = [];
  for (const group of section.querySelectorAll(":scope > section")) {
    const partOfSpeech = group.querySelector(":scope > :is(h2,h3)")?.textContent.trim().toLowerCase();
    if (!partOfSpeech || !WORD_CLASSES.test(partOfSpeech)) continue;
    const definitions = [...group.querySelectorAll(":scope > ol > li")].flatMap(item => {
      // Nested lists and description lists are examples and quotes, not extra senses.
      item.querySelectorAll("ol, ul, dl, style, script").forEach(node => node.remove());
      const text = item.textContent.replace(/\s+/g, " ").trim();
      return text ? [text] : [];
    }).slice(0, 3);
    if (definitions.length) entries.push({ headword: word, partOfSpeech, definitions, pronunciation: "", audioUrl: "", labels: [] });
    if (entries.length === 4) break;
  }
  if (!entries.length) return { kind: "not-found" };

  const url = URL.parse(responseUrl);
  const revision = url?.origin === SITE && url.pathname.match(/^\/w\/rest\.php\/v1\/revision\/(\d+)\/html$/)?.[1];
  const page = revision ? `${SITE}/wiki/Special:PermanentLink/${revision}#Português` : portuguesePage(word);
  return { kind: "entries", entries, source: { name: "wiktionary", page, license: "CC BY-SA 4.0" } };
}
