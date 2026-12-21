import { type RawSessionFile } from './codexParser';

function jsonl(entries: unknown[]): string {
  return entries.map((entry) => JSON.stringify(entry)).join('\n');
}

export function buildDemoCodexFiles(): RawSessionFile[] {
  const index = jsonl([
    {
      id: '7d2c8a91-4f0b-4e11-9c2a-81e6f03d4201',
      thread_name: 'Harden JWT refresh token rotation',
      updated_at: '2026-12-20T18:42:10Z',
    },
    {
      id: '3f1b92e4-1208-49a7-8a15-2c9d40b817ef',
      thread_name: 'Optimize SQLite write batching in ingest worker',
      updated_at: '2026-12-19T11:18:45Z',
    },
    {
      id: '9a4e10d7-77c3-4312-911e-f2b6c04d5518',
      thread_name: 'Fix responsive table overflow on mobile',
      updated_at: '2026-12-18T16:05:22Z',
    },
  ]);

  const authPart1 = jsonl([
    {
      type: 'session_meta',
      timestamp: '2026-12-20T18:10:00Z',
      payload: {
        session_id: '7d2c8a91-4f0b-4e11-9c2a-81e6f03d4201',
        cwd: 'C:\\Users\\dev\\projects\\edge-gateway',
        cli_version: '0.29.1',
        source: { cli: {} },
      },
    },
    {
      type: 'response_item',
      timestamp: '2026-12-20T18:10:01Z',
      payload: {
        role: 'developer',
        content: [
          {
            type: 'input_text',
            text: '<environment_context>AGENTS.md instructions omitted in exported transcript</environment_context>',
          },
        ],
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-20T18:10:12Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'auth-u1',
          type: 'UserMessage',
          content: [
            {
              type: 'text',
              text: 'Audit `src/auth/refresh.ts` for race conditions when two browser tabs refresh the same token simultaneously. Propose a minimal fix with atomic rotation.',
            },
            {
              type: 'local_image',
              path: 'C:\\Users\\dev\\Pictures\\refresh-race-trace.png',
            },
          ],
        },
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-20T18:12:04Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'auth-a1',
          type: 'AgentMessage',
          content: [
            {
              type: 'text',
              text: [
                'I reviewed `src/auth/refresh.ts` and found a classic check-then-revoke gap: both concurrent requests pass `isTokenActive()` before either row is marked rotated.',
                '',
                '### Root Cause Summary',
                '',
                '| Check | Current Behavior | Risk |',
                '| --- | --- | --- |',
                '| Read active token | Plain `SELECT` without row claim | Two tabs read identical row |',
                '| Revoke old token | Separate `UPDATE` after signing | Replay window of ~40ms |',
                '| Reuse detection | Hard-revokes family immediately | Logs out valid parallel tab |',
                '',
                '### Atomic Rotation Patch',
                '',
                'Claim the row in a single `UPDATE ... RETURNING` statement and allow a short grace window for the winning successor token:',
                '',
                '```ts',
                'export async function rotateRefreshToken(db: Database, rawToken: string) {',
                '  const hash = sha256(rawToken);',
                '  const claimed = await db.queryOne<{ id: string; user_id: string; family_id: string }>(',
                '    `UPDATE refresh_tokens',
                '        SET rotated_at = NOW(),',
                '            status = \'rotated\'',
                '      WHERE token_hash = $1',
                '        AND status = \'active\'',
                '        AND expires_at > NOW()',
                '      RETURNING id, user_id, family_id`,',
                '    [hash]',
                '  );',
                '  if (!claimed) {',
                '    throw new TokenRotationError(\'TOKEN_ALREADY_ROTATED\');',
                '  }',
                '  return issueTokenPair(db, claimed.user_id, claimed.family_id);',
                '}',
                '```',
                '',
                '> Note: Adding a 5-second grace cache keyed by `token_hash` prevents false logouts when two tabs race on wake from sleep, while still revoking the family on delayed replay.',
              ].join('\n'),
            },
          ],
        },
      },
    },
  ]);

  const authPart2 = jsonl([
    {
      type: 'session_meta',
      timestamp: '2026-12-20T18:35:00Z',
      payload: {
        session_id: '7d2c8a91-4f0b-4e11-9c2a-81e6f03d4201',
        cwd: 'C:\\Users\\dev\\projects\\edge-gateway',
        cli_version: '0.29.1',
        source: { cli: {} },
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-20T18:35:18Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'auth-u2',
          type: 'UserMessage',
          content: [
            {
              type: 'text',
              text: 'Looks solid. Apply the grace window using our existing `RedisCache` helper and write a concise regression test checklist.',
            },
          ],
        },
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-20T18:42:10Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'auth-a2',
          type: 'AgentMessage',
          content: [
            {
              type: 'text',
              text: [
                'Updated `src/auth/refresh.ts` to check ``redis.get(`refresh:grace:${hash}`)`` before flagging token reuse, and wrote the successor pair with `EX 5` immediately after the atomic claim commits.',
                '',
                '### Regression Checklist',
                '',
                '1. Two simultaneous requests with identical refresh token return **identical** successor tokens within 5 seconds.',
                '2. Presenting the revoked token after 6 seconds triggers full `family_id` revocation.',
                '3. Expired tokens fail before any cache lookup occurs.',
                '4. Database deadlocks do not leave orphaned `rotated` rows.',
                '',
                'All 24 auth unit tests pass (`npm test -- auth`).',
              ].join('\n'),
            },
          ],
        },
      },
    },
  ]);

  const sqliteSession = jsonl([
    {
      type: 'session_meta',
      timestamp: '2026-12-19T11:02:00Z',
      payload: {
        session_id: '3f1b92e4-1208-49a7-8a15-2c9d40b817ef',
        cwd: 'C:\\Users\\dev\\projects\\log-harvester',
        cli_version: '0.29.0',
        source: { cli: {} },
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-19T11:02:19Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'sql-u1',
          type: 'UserMessage',
          content: [
            {
              type: 'text',
              text: 'Ingesting 50k sensor rows takes 18 seconds in SQLite. How do we cut that under 1 second without dropping durability?',
            },
          ],
        },
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-19T11:09:44Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'sql-a1',
          type: 'AgentMessage',
          content: [
            {
              type: 'text',
              text: [
                'Each row is currently committing in its own implicit transaction, triggering 50,000 separate `fsync` calls. Wrap batches of **1,000 rows** in an explicit transaction with WAL mode enabled:',
                '',
                '```sql',
                'PRAGMA journal_mode = WAL;',
                'PRAGMA synchronous = NORMAL;',
                'PRAGMA busy_timeout = 5000;',
                '```',
                '',
                '- Reuse one prepared `INSERT` statement across the entire batch.',
                '- Flush every 1,000 rows or 250ms, whichever fires first.',
                '- Keep `synchronous = FULL` only if power-loss durability of the last committed batch is strictly required.',
                '',
                'On local NVMe this typically drops 50k inserts from ~18s to **240ms–420ms**.',
              ].join('\n'),
            },
          ],
        },
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-19T11:18:45Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'sql-u2',
          type: 'UserMessage',
          content: [
            {
              type: 'text',
              text: 'Verified — 310ms end-to-end on the benchmark fixture. Thanks.',
            },
          ],
        },
      },
    },
  ]);

  const uiSession = jsonl([
    {
      type: 'session_meta',
      timestamp: '2026-12-18T15:52:00Z',
      payload: {
        session_id: '9a4e10d7-77c3-4312-911e-f2b6c04d5518',
        cwd: 'C:\\Users\\dev\\projects\\ledger-web',
        cli_version: '0.28.4',
        source: { cli: {} },
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-18T15:52:14Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'ui-u1',
          type: 'UserMessage',
          content: [
            {
              type: 'text',
              text: 'Our billing table pushes the entire page wider than 390px on iOS Safari. Keep the columns readable without shrinking font sizes.',
            },
          ],
        },
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-18T16:05:22Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'ui-a1',
          type: 'AgentMessage',
          content: [
            {
              type: 'text',
              text: [
                'Wrapped the table in a bounded horizontal scroll container (`overflow-x-auto max-w-full min-w-0`) and added `tabular-nums` to all currency cells so digits align vertically.',
                '',
                'The outer flex parent also missed `min-w-0`, which allowed intrinsic table width to override `overflow-x-auto`.',
              ].join('\n'),
            },
          ],
        },
      },
    },
  ]);

  const guardianSession = jsonl([
    {
      type: 'session_meta',
      timestamp: '2026-12-20T18:41:00Z',
      payload: {
        session_id: 'c8f0211a-9b24-4091-88ac-5d71ef004a12',
        cwd: 'C:\\Users\\dev\\projects\\edge-gateway',
        cli_version: '0.29.1',
        source: { subagent: 'guardian' },
      },
    },
    {
      type: 'event_msg',
      timestamp: '2026-12-20T18:41:12Z',
      payload: {
        type: 'item_completed',
        item: {
          id: 'guard-a1',
          type: 'AgentMessage',
          content: [
            {
              type: 'text',
              text: 'Guardian safety check passed: proposed `npm test -- auth` command stays inside workspace scope with no destructive flags.',
            },
          ],
        },
      },
    },
  ]);

  return [
    {
      name: 'session_index.jsonl',
      relativePath: 'session_index.jsonl',
      content: index,
    },
    {
      name: 'rollout-2026-12-20T18-10-00-7d2c8a91.jsonl',
      relativePath: 'sessions/2026/12/20/rollout-2026-12-20T18-10-00-7d2c8a91.jsonl',
      content: authPart1,
    },
    {
      name: 'rollout-2026-12-20T18-35-00-7d2c8a91.jsonl',
      relativePath: 'sessions/2026/12/20/rollout-2026-12-20T18-35-00-7d2c8a91.jsonl',
      content: authPart2,
    },
    {
      name: 'rollout-2026-12-19T11-02-00-3f1b92e4.jsonl',
      relativePath: 'sessions/2026/12/19/rollout-2026-12-19T11-02-00-3f1b92e4.jsonl',
      content: sqliteSession,
    },
    {
      name: 'rollout-2026-12-18T15-52-00-9a4e10d7.jsonl',
      relativePath: 'sessions/2026/12/18/rollout-2026-12-18T15-52-00-9a4e10d7.jsonl',
      content: uiSession,
    },
    {
      name: 'rollout-2026-12-20T18-41-00-c8f0211a.jsonl',
      relativePath: 'sessions/2026/12/20/rollout-2026-12-20T18-41-00-c8f0211a.jsonl',
      content: guardianSession,
    },
  ];
}
