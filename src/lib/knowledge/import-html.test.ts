import { test } from "node:test";
import assert from "node:assert/strict";
import { createKnowledgeHtml } from "./html";
import { prepareImportedKnowledgeHtml, prepareKnowledgeFrameHtml } from "./import-html";

test("imported table-of-contents links stay inside srcDoc", () => {
  const imported = prepareImportedKnowledgeHtml('<html><head></head><body><a href="#part-1" target="_top">第一节</a><h2 id="part-1">第一节正文</h2></body></html>');
  const framed = prepareKnowledgeFrameHtml(imported);
  assert.match(framed, /href="about:srcdoc#part-1"/);
  assert.doesNotMatch(framed, /target="_top"/);
  assert.match(framed, /id="part-1"/);
  assert.match(framed, /base-uri 'none'/);
});

test("generated chapter links work without changing stored HTML", () => {
  const stored = createKnowledgeHtml("标题", "摘要", [{ title: "第一节", body: "<p>内容</p>" }]);
  assert.match(stored, /href="#section-1"/);
  assert.match(prepareKnowledgeFrameHtml(stored), /href="about:srcdoc#section-1"/);
});

test("external links and non-anchor markup remain intact", () => {
  const html = '<a href="https://example.com">外部</a><a href=\'#section-2\'>第二节</a><a href=#section-3>第三节</a>';
  assert.equal(prepareKnowledgeFrameHtml(html), '<a href="https://example.com">外部</a><a href=\'about:srcdoc#section-2\'>第二节</a><a href="about:srcdoc#section-3">第三节</a>');
});
