import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, createZipArchive } from './zip';
import { formatSessionHtml } from './htmlExport';
import { type CodexSession } from './codexParser';

test('crc32 matches standard vector for "123456789"', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('createZipArchive writes valid PKZIP local, central, and EOCD signatures', () => {
  const archive = createZipArchive([
    { name: 'one.md', content: '# Hello\n' },
    { name: 'nested/two.html', content: '<p>World</p>' },
  ]);

  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50);

  // Locate End of Central Directory (last 22 bytes when no archive comment is set).
  const eocdOffset = archive.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
});

test('formatSessionHtml escapes HTML and includes part anchors and metadata', () => {
  const session: CodexSession = {
    id: 'sess-html-1',
    title: 'XSS <script> & Check',
    cwd: 'C:\\repo',
    cliVersion: '0.29.1',
    sourceLabel: 'cli',
    isSubagent: false,
    firstTimestamp: '2026-12-20T10:00:00Z',
    lastTimestamp: '2026-12-20T10:05:00Z',
    firstTimestampMs: Date.parse('2026-12-20T10:00:00Z'),
    lastTimestampMs: Date.parse('2026-12-20T10:05:00Z'),
    sourceFiles: ['part1.jsonl', 'part2.jsonl'],
    messageCount: 2,
    messages: [
      {
        id: 'm1',
        role: 'user',
        timestamp: '2026-12-20T10:00:00Z',
        timestampMs: Date.parse('2026-12-20T10:00:00Z'),
        text: 'Check <b>tag</b>',
        images: [{ path: 'C:\\img.png', name: 'img.png' }],
        sourceFile: 'part1.jsonl',
        partNumber: 1,
      },
      {
        id: 'm2',
        role: 'assistant',
        timestamp: '2026-12-20T10:05:00Z',
        timestampMs: Date.parse('2026-12-20T10:05:00Z'),
        text: 'Safe `ok`.',
        images: [],
        sourceFile: 'part2.jsonl',
        partNumber: 2,
      },
    ],
  };

  const html = formatSessionHtml(session, 'body { color: #111; }', 'a4');
  assert.ok(html.includes('XSS &lt;script&gt; &amp; Check'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('id="part-1"'));
  assert.ok(html.includes('id="part-2"'));
  assert.ok(html.includes('[Attached image: img.png]'));
  assert.ok(html.includes('@page { size: a4;'));
});
