// The Markdown renderer for coach replies and session logs (src/lib/markdown.ts). It lives outside core/
// but is tested here, where the test runner looks.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createMarkdown, safeHref } from '../markdown.ts';

const render = (src: string) => createMarkdown().parse(src) as string;

test('markdown shows raw HTML as text and demotes headings', () => {
  const out = render('# Title\n\n<script>alert(1)</script>');
  assert.match(out, /<h2 class="md-h1">Title<\/h2>/);
  assert.match(out, /&lt;script&gt;/);
  assert.doesNotMatch(out, /<script>/);
});

test('markdown drops script links and keeps safe ones', () => {
  for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', 'vbscript:x']) {
    assert.equal(safeHref(href), false, href);
  }
  for (const href of ['https://example.com', 'http://example.com', 'mailto:a@b.c', '/vault', '#top', 'notes.md']) {
    assert.equal(safeHref(href), true, href);
  }
  const bad = render('[click](javascript:alert(1)) <javascript:alert(2)>');
  assert.doesNotMatch(bad, /href/);
  assert.match(bad, /click/);
  // An entity-encoded scheme stays inert text in the attribute (&amp;#106; is not decoded to "j").
  assert.doesNotMatch(render('[x](&#106;avascript:alert(1))'), /href="&#106;|href="javascript/i);
  const good = render('[docs](https://example.com "Docs") [here](/vault)');
  assert.match(good, /<a href="https:\/\/example.com" title="Docs" target="_blank" rel="noopener noreferrer">docs<\/a>/);
  assert.match(good, /<a href="\/vault">here<\/a>/);
});

test('markdown never loads images, it shows their alt text', () => {
  const out = render('![a <b> chart](https://tracker.example/p.png)');
  assert.doesNotMatch(out, /<img|tracker/);
  assert.match(out, /a &lt;b&gt; chart/);
});
