import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderMarkdown } from '../src/lib/content/markdown.js';
import { updateCaptions } from '../scripts/captions/markdown.js';

const a = 'figures/one-4x3.webp';
const b = 'figures/two-3x4.webp';
const row = 'row:' + a;
const source = `## A place *June 2*\n\n![First](${a})\n![Second](${b})\n\nMore text.`;

test('adds, edits and removes individual and shared captions without disturbing other Markdown', () => {
  const draft = updateCaptions(source, { [a]: 'Hello "world" & friends', [b]: 'Two', [row]: 'A *pair* of <bikes>' });
  const html = renderMarkdown(draft);
  assert.ok(html.includes('<figcaption>Hello "world" &#x26; friends</figcaption>'));
  assert.ok(html.includes('<figcaption><em>A *pair* of &#x3C;bikes></em></figcaption>'));
  const edit = updateCaptions(draft, { [a]: 'One', [row]: 'Both' });
  assert.equal(edit, source.replace(a + ')', a + ' "One")').replace(b + ')', b + ' "Two")\n*Both*'));
  assert.equal(updateCaptions(edit, { [a]: '', [b]: '', [row]: '' }), source);
});

test('only allows captions for photos present in the original draft', () => {
  assert.throws(() => updateCaptions(source, { 'figures/other-3x4.webp': 'No' }));
  assert.throws(() => updateCaptions('An ordinary paragraph', { [row]: 'No' }));
  assert.equal(updateCaptions(source, {}), source);
});
