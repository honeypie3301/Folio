import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSessionMarkdown,
  parseCodexFiles,
  parseSessionIndex,
  sanitizeFilename,
} from './codexParser';

test('parseSessionIndex extracts valid thread titles and ignores blank/malformed lines', () => {
  const raw = [
    '{"id":"sess-1","thread_name":"Refactor auth middleware","updated_at":"2026-12-10T10:00:00Z"}',
    '{not valid json',
    '',
    '{"id":"sess-2","thread_name":"Debug Windows PDF export"}',
  ].join('\n');

  const map = parseSessionIndex(raw);
  assert.equal(map.size, 2);
  assert.equal(map.get('sess-1')?.thread_name, 'Refactor auth middleware');
  assert.equal(map.get('sess-2')?.thread_name, 'Debug Windows PDF export');
});

test('parseCodexFiles groups multi-file sessions, ignores response_item prompts, and sorts chronologically', () => {
  const indexContent = JSON.stringify({
    id: 'abc-123',
    thread_name: 'Multi-file parser migration',
    updated_at: '2026-12-15T14:30:00Z',
  });

  const part2 = [
    JSON.stringify({
      type: 'session_meta',
      timestamp: '2026-12-15T14:00:00Z',
      payload: {
        session_id: 'abc-123',
        cwd: 'C:\\dev\\transcript',
        cli_version: '0.28.0',
        source: { cli: {} },
      },
    }),
    JSON.stringify({
      type: 'response_item',
      timestamp: '2026-12-15T14:01:00Z',
      payload: {
        role: 'developer',
        content: [{ type: 'input_text', text: '<environment_context>AGENTS.md</environment_context>' }],
      },
    }),
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-12-15T14:10:00Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'm2',
          type: 'AgentMessage',
          content: [{ type: 'text', text: 'Done migrating parser.' }],
        },
      },
    }),
  ].join('\n');

  const part1 = [
    JSON.stringify({
      type: 'session_meta',
      timestamp: '2026-12-15T13:55:00Z',
      payload: {
        session_id: 'abc-123',
        cwd: 'C:\\dev\\transcript',
        cli_version: '0.28.0',
      },
    }),
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-12-15T13:56:00Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'm1',
          type: 'UserMessage',
          content: [
            { type: 'text', text: 'Migrate the parser module.' },
            { type: 'local_image', path: 'C:\\tmp\\diagram.png' },
          ],
        },
      },
    }),
    // Duplicate message that should be deduplicated
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-12-15T14:10:00Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'm2',
          type: 'AgentMessage',
          content: [{ type: 'text', text: 'Done migrating parser.' }],
        },
      },
    }),
  ].join('\n');

  const subagentFile = [
    JSON.stringify({
      type: 'session_meta',
      timestamp: '2026-12-15T14:20:00Z',
      payload: {
        session_id: 'guard-999',
        cwd: 'C:\\dev\\transcript',
        source: { subagent: 'guardian' },
      },
    }),
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-12-15T14:21:00Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'g1',
          type: 'AgentMessage',
          content: [{ type: 'text', text: 'Review approved.' }],
        },
      },
    }),
  ].join('\n');

  const result = parseCodexFiles([
    { name: 'session_index.jsonl', relativePath: 'session_index.jsonl', content: indexContent },
    { name: 'rollout-2.jsonl', relativePath: 'sessions/2026/rollout-2.jsonl', content: part2 },
    { name: 'rollout-1.jsonl', relativePath: 'sessions/2026/rollout-1.jsonl', content: part1 },
    { name: 'guardian.jsonl', relativePath: 'sessions/2026/guardian.jsonl', content: subagentFile },
  ]);

  assert.equal(result.hasIndex, true);
  assert.equal(result.sessions.length, 2);
  assert.equal(result.subagentCount, 1);

  const main = result.sessions.find((s) => s.id === 'abc-123');
  assert.ok(main);
  assert.equal(main.title, 'Multi-file parser migration');
  assert.equal(main.isSubagent, false);
  assert.equal(main.messages.length, 2);
  assert.equal(main.messages[0].role, 'user');
  assert.equal(main.messages[0].partNumber, 1);
  assert.equal(main.messages[0].images.length, 1);
  assert.equal(main.messages[0].images[0].name, 'diagram.png');
  assert.equal(main.messages[1].role, 'assistant');
  assert.equal(main.messages[1].partNumber, 2);
  assert.equal(main.sourceFiles.length, 2);

  const guard = result.sessions.find((s) => s.id === 'guard-999');
  assert.ok(guard);
  assert.equal(guard.isSubagent, true);
  assert.equal(guard.sourceLabel, 'subagent:guardian');

  const md = formatSessionMarkdown(main);
  assert.ok(md.includes('# Multi-file parser migration'));
  assert.ok(md.includes('[Attached image: diagram.png]'));
  assert.ok(!md.includes('AGENTS.md'));
});

test('parseCodexFiles handles standalone jsonl without session_meta and sanitizes filenames', () => {
  const raw = JSON.stringify({
    type: 'event_msg',
    timestamp: '2026-12-16T08:00:00Z',
    payload: {
      type: 'item_completed',
      item: {
        type: 'UserMessage',
        content: [{ type: 'text', text: 'Quick standalone question?' }],
      },
    },
  });

  const parsed = parseCodexFiles([
    {
      name: 'rollout-12345678-1234-1234-1234-123456789abc.jsonl',
      relativePath: 'rollout-12345678-1234-1234-1234-123456789abc.jsonl',
      content: `${raw}\nnot-json`,
    },
  ]);

  assert.equal(parsed.sessions.length, 1);
  assert.equal(parsed.sessions[0].id, '12345678-1234-1234-1234-123456789abc');
  assert.equal(parsed.sessions[0].title, 'Quick standalone question?');
  assert.equal(parsed.ignoredLines, 1);

  assert.equal(sanitizeFilename('API / Auth: v2?'), 'API-Auth-v2');
});

test('parseCodexFiles decodes legacy event_msg user_message/agent_message and response_item fallback', () => {
  const legacyEventFile = [
    JSON.stringify({
      type: 'session_meta',
      timestamp: '2026-06-02T11:00:00Z',
      payload: {
        id: 'legacy-evt-1',
        cwd: 'C:\\dev\\old',
        cli_version: '0.45.0',
      },
    }),
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-06-02T11:01:00Z',
      payload: {
        type: 'user_message',
        message: 'Why is the build failing?',
      },
    }),
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-06-02T11:02:00Z',
      payload: {
        type: 'agent_message',
        message: 'Checking tsconfig compiler options.',
      },
    }),
  ].join('\n');

  const responseFallbackFile = [
    JSON.stringify({
      type: 'session_meta',
      timestamp: '2026-10-15T09:00:00Z',
      payload: {
        id: 'resp-only-1',
        cwd: 'C:\\dev\\oct',
      },
    }),
    JSON.stringify({
      type: 'response_item',
      timestamp: '2026-10-15T09:00:05Z',
      payload: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: '<environment_context>\n<cwd>C:\\dev\\oct</cwd>\n</environment_context>' }],
      },
    }),
    JSON.stringify({
      type: 'response_item',
      timestamp: '2026-10-15T09:00:06Z',
      payload: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: '# AGENTS.md instructions\nRules here' }],
      },
    }),
    JSON.stringify({
      type: 'response_item',
      timestamp: '2026-10-15T09:00:10Z',
      payload: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: 'Summarize my October commits.' }],
      },
    }),
    JSON.stringify({
      type: 'response_item',
      timestamp: '2026-10-15T09:00:20Z',
      payload: {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: 'Here are the highlights.' }],
      },
    }),
  ].join('\n');

  const result = parseCodexFiles([
    { name: 'old.jsonl', relativePath: '2026/06/02/old.jsonl', content: legacyEventFile },
    { name: 'oct.jsonl', relativePath: '2026/10/15/oct.jsonl', content: responseFallbackFile },
  ]);

  assert.equal(result.sessions.length, 2);

  const legacyEvt = result.sessions.find((s) => s.id === 'legacy-evt-1');
  assert.ok(legacyEvt);
  assert.equal(legacyEvt.messages.length, 2);
  assert.equal(legacyEvt.messages[0].text, 'Why is the build failing?');
  assert.equal(legacyEvt.messages[1].text, 'Checking tsconfig compiler options.');

  const respOnly = result.sessions.find((s) => s.id === 'resp-only-1');
  assert.ok(respOnly);
  assert.equal(respOnly.messages.length, 2);
  assert.equal(respOnly.messages[0].text, 'Summarize my October commits.');
  assert.equal(respOnly.messages[1].text, 'Here are the highlights.');
});

test('parseCodexFiles isolates subagent files sharing a parent session_id', () => {
  const parent = [
    JSON.stringify({
      type: 'session_meta',
      timestamp: '2026-12-10T10:00:00Z',
      payload: {
        session_id: 'shared-parent-id',
        id: 'shared-parent-id',
        source: 'cli',
      },
    }),
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-12-10T10:01:00Z',
      payload: {
        type: 'item_completed',
        item: { id: 'u1', type: 'UserMessage', content: [{ type: 'text', text: 'Diagnose custom wand core crashes' }] },
      },
    }),
  ].join('\n');

  const subagent = [
    JSON.stringify({
      type: 'session_meta',
      timestamp: '2026-12-10T10:02:00Z',
      payload: {
        session_id: 'shared-parent-id',
        id: 'child-subagent-id',
        source: { subagent: 'guardian' },
      },
    }),
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-12-10T10:03:00Z',
      payload: {
        type: 'item_completed',
        item: { id: 'a1', type: 'AgentMessage', content: [{ type: 'text', text: 'Policy check ok.' }] },
      },
    }),
  ].join('\n');

  const result = parseCodexFiles([
    { name: 'sub.jsonl', relativePath: '2026/12/10/sub.jsonl', content: subagent },
    { name: 'main.jsonl', relativePath: '2026/12/10/main.jsonl', content: parent },
  ]);

  assert.equal(result.sessions.length, 2);
  assert.equal(result.subagentCount, 1);

  const main = result.sessions.find((s) => !s.isSubagent);
  assert.ok(main);
  assert.equal(main.id, 'shared-parent-id');
  assert.equal(main.messages.length, 1);
  assert.equal(main.title, 'Diagnose custom wand core crashes');

  const sub = result.sessions.find((s) => s.isSubagent);
  assert.ok(sub);
  assert.equal(sub.id, 'child-subagent-id');
});

test('parseCodexFiles decodes early 2026/06/02 typeless metadata, record_type messages, and path timestamp fallback', () => {
  const juneSession = [
    JSON.stringify({ record_type: 'state' }),
    JSON.stringify({
      id: 'june-0602-sess',
      instructions: null,
      cwd: 'C:\\Users\\cocoy\\Documents\\GitHub\\Folio',
    }),
    JSON.stringify({
      role: 'user',
      content: [{ type: 'input_text', text: { value: 'Inspect June rollout format' } }],
    }),
    JSON.stringify({
      record_type: 'message',
      role: 'assistant',
      content: { type: 'output_text', text: 'Decoded early rollout message.' },
    }),
  ].join('\n');

  const partialEventSession = [
    JSON.stringify({
      type: 'session_meta',
      timestamp: '2026-10-02T09:00:00Z',
      payload: { id: 'partial-evt-1', cwd: 'C:\\dev\\oct' },
    }),
    JSON.stringify({
      type: 'response_item',
      timestamp: '2026-10-02T09:00:05Z',
      payload: {
        type: 'input_message',
        content: [{ type: 'input_text', text: 'Keep user prompt alongside partial event_msg' }],
      },
    }),
    JSON.stringify({
      type: 'response_item',
      timestamp: '2026-10-02T09:00:10Z',
      payload: {
        type: 'output_message',
        content: [{ type: 'output_text', text: 'Both turns preserved.' }],
      },
    }),
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-10-02T09:00:10Z',
      payload: {
        type: 'agent_message',
        message: 'Both turns preserved.',
      },
    }),
  ].join('\n');

  const execJsonSession = [
    JSON.stringify({
      type: 'item.completed',
      item: { id: 'ex1', type: 'UserMessage', content: [{ type: 'text', text: 'Run exec json' }] },
    }),
    JSON.stringify({
      type: 'assistant_message',
      message: 'Exec completed cleanly.',
    }),
  ].join('\n');

  const result = parseCodexFiles([
    {
      name: 'rollout-2026-06-02T11-20-00-june-0602-sess.jsonl',
      relativePath: '2026/06/02/rollout-2026-06-02T11-20-00-june-0602-sess.jsonl',
      content: juneSession,
    },
    {
      name: 'rollout-2026-10-02T09-00-00-partial-evt-1.jsonl',
      relativePath: '2026/10/02/rollout-2026-10-02T09-00-00-partial-evt-1.jsonl',
      content: partialEventSession,
    },
    {
      name: 'rollout-2026-06-02T14-05-00-aaaa1111-2222-3333-4444-555566667777.jsonl',
      relativePath: '2026/06/02/rollout-2026-06-02T14-05-00-aaaa1111-2222-3333-4444-555566667777.jsonl',
      content: execJsonSession,
    },
  ]);

  assert.equal(result.sessions.length, 3);

  const june = result.sessions.find((s) => s.id === 'june-0602-sess');
  assert.ok(june);
  assert.equal(june.title, 'Inspect June rollout format');
  assert.equal(june.messages.length, 2);
  assert.equal(june.messages[1].text, 'Decoded early rollout message.');
  assert.ok(june.lastTimestampMs > 0);
  assert.ok(june.lastTimestamp.startsWith('2026-06-02T11:20:00'));

  const partial = result.sessions.find((s) => s.id === 'partial-evt-1');
  assert.ok(partial);
  assert.equal(partial.messages.length, 2);
  assert.equal(partial.messages[0].role, 'user');
  assert.equal(partial.messages[0].text, 'Keep user prompt alongside partial event_msg');
  assert.equal(partial.messages[1].role, 'assistant');
  assert.equal(partial.messages[1].text, 'Both turns preserved.');

  const execSess = result.sessions.find((s) => s.id === 'aaaa1111-2222-3333-4444-555566667777');
  assert.ok(execSess);
  assert.equal(execSess.messages.length, 2);
  assert.equal(execSess.messages[0].text, 'Run exec json');
  assert.equal(execSess.messages[1].text, 'Exec completed cleanly.');
});


