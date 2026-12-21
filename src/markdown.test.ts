import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInline, parseMarkdown, sanitizeHref } from './markdown';

test('parseMarkdown extracts headings, code blocks, tables, lists, and blockquotes', () => {
  const md = [
    '# Heading One',
    '',
    'Paragraph with **bold**, *italic*, and `inline()`.',
    '',
    '> Quoted line',
    '',
    '- alpha',
    '- beta',
    '',
    '| Key | Value |',
    '| --- | --- |',
    '| A | 1 |',
    '',
    '```ts',
    'const x = 42;',
    '```',
  ].join('\n');

  const blocks = parseMarkdown(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'blockquote');
  assert.equal(blocks[3].type, 'list');
  assert.equal(blocks[4].type, 'table');
  assert.equal(blocks[5].type, 'code');

  if (blocks[5].type === 'code') {
    assert.equal(blocks[5].lang, 'ts');
    assert.equal(blocks[5].code, 'const x = 42;');
  }
});

test('sanitizeHref blocks unsafe javascript URLs and allows https/http/mailto', () => {
  assert.equal(sanitizeHref('javascript:alert(1)'), null);
  assert.equal(sanitizeHref('https://example.com/docs'), 'https://example.com/docs');
  assert.equal(sanitizeHref('mailto:test@example.com'), 'mailto:test@example.com');

  const tokens = parseInline('[click](javascript:void(0)) and [safe](https://example.com)');
  const links = tokens.filter((t) => t.type === 'link');
  assert.equal(links.length, 1);
  if (links[0].type === 'link') {
    assert.equal(links[0].label, 'safe');
  }
});
