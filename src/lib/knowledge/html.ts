export type KnowledgeSection = { title: string; body: string };

const allowedTags = new Set(["p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "h3", "h4", "blockquote", "pre", "code", "table", "thead", "tbody", "tr", "th", "td", "hr", "a"]);

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

export function createKnowledgeHtml(title: string, summary: string, sections: KnowledgeSection[]) {
  const links = sections.map((section, index) => `<a href="#section-${index + 1}">${escapeHtml(section.title)}</a>`).join("");
  const content = sections.map((section, index) => `<section id="section-${index + 1}"><span class="section-index">${String(index + 1).padStart(2, "0")}</span><h2>${escapeHtml(section.title)}</h2>${sanitizeKnowledgeMarkup(section.body)}</section>`).join("");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><title>${escapeHtml(title)}</title><style>
    *{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:22px}body{margin:0;background:#f7faf7;color:#253b33;font:15px/1.85 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}.page{max-width:820px;margin:0 auto;padding:40px 24px 72px}.intro{padding:30px 32px;border-radius:18px;background:#e9f2e9;border:1px solid #dce9de}.eyebrow{font-size:12px;color:#5e8069;font-weight:700;letter-spacing:.08em}.intro h1{font-size:30px;line-height:1.3;margin:12px 0;color:#29473a}.intro p{margin:0;color:#667a6e}.toc{display:grid;grid-template-columns:1fr 1fr;gap:8px 16px;margin:18px 0 34px;padding:18px 20px;background:#fff;border:1px solid #e2ebe4;border-radius:14px}.toc-title{grid-column:1/-1;margin:0 0 4px;font-size:13px;color:#5e7666}.toc a{color:#4c7660;text-decoration:none;font-size:13px}.toc a:hover{text-decoration:underline;color:#2f5f4b}section{position:relative;margin:14px 0;padding:25px 28px 28px;background:#fff;border:1px solid #e2ebe4;border-radius:14px;scroll-margin-top:16px}section h2{margin:0 0 16px;padding-right:35px;font-size:20px;line-height:1.45;color:#2e4c3d}.section-index{position:absolute;right:22px;top:23px;color:#9bb2a0;font-size:11px;font-weight:700}h3{margin:22px 0 8px;color:#365b47;font-size:16px}p{margin:9px 0}ul,ol{padding-left:1.35em}li{padding-left:4px;margin:4px 0}strong{color:#355d48}blockquote{margin:16px 0;padding:12px 16px;border-left:3px solid #87ae92;background:#f2f7f1;color:#536d5a;border-radius:0 8px 8px 0}pre{overflow:auto;padding:16px 18px;border-radius:10px;background:#202a29;color:#e5eee6;font:13px/1.7 ui-monospace,SFMono-Regular,Menlo,monospace}code{padding:2px 5px;border-radius:4px;background:#eef4ee;color:#375d48;font: .92em ui-monospace,SFMono-Regular,Menlo,monospace}pre code{padding:0;background:transparent;color:inherit}table{width:100%;border-collapse:collapse;margin:15px 0;font-size:13px}th,td{padding:9px 11px;border:1px solid #e2ebe4;text-align:left}th{background:#f2f7f2;color:#3d604b}a{color:#397657}hr{border:0;border-top:1px solid #e7eee8;margin:22px 0}@media(max-width:600px){.page{padding:20px 14px 40px}.intro{padding:23px 20px}.intro h1{font-size:24px}section{padding:20px 18px}.toc{grid-template-columns:1fr;padding:15px}.toc-title{grid-column:auto}}
    </style></head><body><main class="page"><header class="intro"><span class="eyebrow">知识点总结</span><h1>${escapeHtml(title)}</h1><p>${escapeHtml(summary)}</p></header><nav class="toc" aria-label="重点内容目录"><h2 class="toc-title">本页重点</h2>${links}</nav>${content}</main></body></html>`;
}

export function sanitizeKnowledgeMarkup(input: string) {
  let value = input.slice(0, 40_000)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|video|audio|canvas|link|meta|base)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|video|audio|canvas|link|meta|base)\b[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(?:style|srcdoc|formaction)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+href\s*=\s*(["'])\s*javascript:[\s\S]*?\1/gi, "");
  value = value.replace(/<\/?([a-z][a-z0-9]*)\b([^>]*)>/gi, (tag, name: string, attributes: string) => {
    const normalizedName = name.toLowerCase();
    if (!allowedTags.has(normalizedName)) return "";
    const closing = /^<\//.test(tag);
    if (closing) return `</${normalizedName}>`;
    const href = normalizedName === "a" ? attributes.match(/\shref\s*=\s*(["'])(.*?)\1/i)?.[2] : undefined;
    const safeHref = href && (/^#[\w-]+$/.test(href) || /^https:\/\//i.test(href)) ? ` href="${escapeHtml(href)}"` : "";
    const isVoid = ["br", "hr"].includes(normalizedName);
    return `<${normalizedName}${safeHref}${isVoid ? "" : ""}>`;
  });
  return value;
}
