export const MAX_IMPORTED_HTML_BYTES = 512 * 1024;

const importCsp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">`;

/** Keep the author's HTML and anchors, while isolating it from the application. */
export function prepareImportedKnowledgeHtml(input: string) {
  const html = input.replace(/^\uFEFF/, "").trim();
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (openingTag) => `${openingTag}${importCsp}`);
  }
  if (/<html\b[^>]*>/i.test(html)) {
    return html.replace(/<html\b[^>]*>/i, (openingTag) => `${openingTag}<head>${importCsp}</head>`);
  }
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">${importCsp}</head><body>${html}</body></html>`;
}
