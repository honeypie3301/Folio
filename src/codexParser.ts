export type MessageRole = 'user' | 'assistant';

export interface CodexImagePart {
  path: string;
  name: string;
  previewUrl?: string;
}

export interface CodexMessage {
  id: string;
  role: MessageRole;
  timestamp: string;
  timestampMs: number;
  text: string;
  images: CodexImagePart[];
  sourceFile: string;
  partNumber: number;
}

export interface CodexIndexEntry {
  id: string;
  thread_name: string;
  updated_at?: string;
}

export interface CodexSession {
  id: string;
  title: string;
  cwd: string;
  cliVersion: string;
  sourceLabel: string;
  isSubagent: boolean;
  messages: CodexMessage[];
  firstTimestamp: string;
  lastTimestamp: string;
  firstTimestampMs: number;
  lastTimestampMs: number;
  sourceFiles: string[];
  messageCount: number;
}

export interface RawSessionFile {
  name: string;
  relativePath: string;
  content: string;
}

export interface ParsedWorkspace {
  sessions: CodexSession[];
  totalFiles: number;
  sessionFiles: number;
  subagentCount: number;
  ignoredLines: number;
  hasIndex: boolean;
  sourceLabel: string;
}

interface SessionAccumulator {
  id: string;
  cwd: string;
  cliVersion: string;
  sourceLabel: string;
  isSubagent: boolean;
  messages: CodexMessage[];
  seenKeys: Set<string>;
  sourceFiles: Set<string>;
  metaTimestampMs: number;
  metaTimestamp: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function getBaseName(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

function parseTimestampMs(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return 0;
}

function detectSubagent(source: unknown): { isSubagent: boolean; label: string } {
  if (typeof source === 'string') {
    const lower = source.toLowerCase();
    if (lower.includes('subagent') || lower.includes('guardian')) {
      return { isSubagent: true, label: source };
    }
    return { isSubagent: false, label: source };
  }

  const rec = asRecord(source);
  if (!rec) {
    return { isSubagent: false, label: '' };
  }

  if (Object.prototype.hasOwnProperty.call(rec, 'subagent') && rec.subagent !== null && rec.subagent !== false && rec.subagent !== '') {
    if (typeof rec.subagent === 'string') {
      return { isSubagent: true, label: `subagent:${rec.subagent}` };
    }
    const sub = asRecord(rec.subagent);
    if (sub) {
      if (typeof sub.kind === 'string' && sub.kind) {
        return { isSubagent: true, label: `subagent:${sub.kind}` };
      }
      if (typeof sub.role === 'string' && sub.role) {
        return { isSubagent: true, label: `subagent:${sub.role}` };
      }
      const keys = Object.keys(sub);
      if (keys.length > 0) {
        return { isSubagent: true, label: `subagent:${keys[0]}` };
      }
    }
    return { isSubagent: true, label: 'subagent' };
  }

  const keys = Object.keys(rec);
  return { isSubagent: false, label: keys[0] ?? '' };
}

function extractMessageParts(
  rawContent: unknown,
  imageUrls?: Map<string, string>,
): { text: string; images: CodexImagePart[] } {
  const textParts: string[] = [];
  const images: CodexImagePart[] = [];

  if (typeof rawContent === 'string') {
    if (rawContent.length > 0) {
      textParts.push(rawContent);
    }
    return { text: textParts.join(''), images };
  }

  let partsList: unknown[] | null = Array.isArray(rawContent) ? rawContent : null;
  if (!partsList) {
    const singleObj = asRecord(rawContent);
    if (!singleObj) {
      return { text: '', images };
    }
    if (Array.isArray(singleObj.parts)) {
      partsList = singleObj.parts;
    } else {
      partsList = [singleObj];
    }
  }

  for (const part of partsList) {
    if (typeof part === 'string') {
      textParts.push(part);
      continue;
    }

    const obj = asRecord(part);
    if (!obj) {
      continue;
    }

    const partType = typeof obj.type === 'string' ? obj.type.toLowerCase() : '';
    if (partType === 'local_image' || partType === 'image' || partType === 'input_image') {
      const imgPath =
        (typeof obj.path === 'string' && obj.path) ||
        (typeof obj.image_url === 'string' && obj.image_url) ||
        'attachment.png';
      const name = getBaseName(imgPath);
      const previewUrl =
        imageUrls?.get(imgPath.replace(/\\/g, '/').toLowerCase()) ??
        imageUrls?.get(name.toLowerCase());
      images.push({ path: imgPath, name, previewUrl });
      continue;
    }

    if (typeof obj.text === 'string' && obj.text.length > 0) {
      textParts.push(obj.text);
      continue;
    }

    const textObj = asRecord(obj.text);
    if (textObj && typeof textObj.value === 'string' && textObj.value.length > 0) {
      textParts.push(textObj.value);
      continue;
    }

    if (typeof obj.content === 'string' && obj.content.length > 0) {
      textParts.push(obj.content);
    }
  }

  return {
    text: textParts.join('\n').trim(),
    images,
  };
}

function deriveFallbackTitle(sessionId: string, messages: CodexMessage[]): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.text.trim().length > 0);
  if (firstUser) {
    const firstLine = firstUser.text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0);
    if (firstLine) {
      const clean = firstLine.replace(/^#+\s*/, '');
      return clean.length > 72 ? `${clean.slice(0, 69)}...` : clean;
    }
  }
  const firstAny = messages.find((m) => m.text.trim().length > 0);
  if (firstAny) {
    const firstLine = firstAny.text.split(/\r?\n/)[0].trim();
    return firstLine.length > 72 ? `${firstLine.slice(0, 69)}...` : firstLine;
  }
  return `Session ${sessionId.slice(0, 8)}`;
}

function extractFallbackSessionId(fileName: string): string {
  const base = stripExtension(getBaseName(fileName));
  const uuidMatch = base.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return uuidMatch ? uuidMatch[0] : base;
}

export function parseSessionIndex(content: string): Map<string, CodexIndexEntry> {
  const map = new Map<string, CodexIndexEntry>();
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    try {
      const parsed = asRecord(JSON.parse(line));
      if (!parsed) continue;
      const id = typeof parsed.id === 'string' ? parsed.id.trim() : '';
      const threadName = typeof parsed.thread_name === 'string' ? parsed.thread_name.trim() : '';
      if (!id || !threadName) continue;
      map.set(id, {
        id,
        thread_name: threadName,
        updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : undefined,
      });
    } catch {
      continue;
    }
  }

  return map;
}

function isInjectedPromptWrapper(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('<environment_context>') ||
    lower.startsWith('<permissions instructions>') ||
    lower.startsWith('<collaboration_mode>') ||
    lower.startsWith('<skills_instructions>') ||
    lower.startsWith('<user_instructions>') ||
    lower.startsWith('<instructions>') ||
    lower.startsWith('<app-context>') ||
    lower.startsWith('<system-reminder>') ||
    lower.startsWith('# agents.md instructions') ||
    lower.startsWith('<turn_aborted>')
  ) {
    return true;
  }
  return false;
}

function extractSimpleText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  const rec = asRecord(value);
  if (rec) {
    if (typeof rec.value === 'string') return rec.value.trim();
    if (typeof rec.text === 'string') return rec.text.trim();
  }
  return '';
}

function extractFallbackTimestampFromPath(filePath: string): { iso: string; ms: number } {
  const normalized = filePath.replace(/\\/g, '/');
  const rollMatch = normalized.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})/);
  if (rollMatch) {
    const [, y, m, d, hh, mm, ss] = rollMatch;
    const ms = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)).getTime();
    if (Number.isFinite(ms) && ms > 0) {
      return { iso: `${y}-${m}-${d}T${hh}:${mm}:${ss}`, ms };
    }
  }
  const dirMatch = normalized.match(/(?:^|\/)(\d{4})\/(\d{2})\/(\d{2})(?:\/|$)/);
  if (dirMatch) {
    const [, y, m, d] = dirMatch;
    const ms = new Date(Number(y), Number(m) - 1, Number(d), 0, 0, 0).getTime();
    if (Number.isFinite(ms) && ms > 0) {
      return { iso: `${y}-${m}-${d}T00:00:00`, ms };
    }
  }
  return { iso: '', ms: 0 };
}

function hasBothRoles(turns: PendingTurn[]): boolean {
  let hasUser = false;
  let hasAssistant = false;
  for (const turn of turns) {
    if (turn.role === 'user') hasUser = true;
    else if (turn.role === 'assistant') hasAssistant = true;
    if (hasUser && hasAssistant) return true;
  }
  return false;
}

function extractFallbackImages(rawImages: unknown, imageUrls?: Map<string, string>): CodexImagePart[] {
  if (!Array.isArray(rawImages)) return [];
  const out: CodexImagePart[] = [];
  for (const item of rawImages) {
    const imgPath =
      typeof item === 'string'
        ? item
        : (() => {
            const rec = asRecord(item);
            if (!rec) return '';
            if (typeof rec.path === 'string' && rec.path) return rec.path;
            if (typeof rec.image_url === 'string' && rec.image_url) return rec.image_url;
            return '';
          })();
    if (!imgPath) continue;
    const name = getBaseName(imgPath);
    const previewUrl =
      imageUrls?.get(imgPath.replace(/\\/g, '/').toLowerCase()) ??
      imageUrls?.get(name.toLowerCase());
    out.push({ path: imgPath, name, previewUrl });
  }
  return out;
}

interface PendingTurn {
  itemId: string;
  role: MessageRole;
  timestamp: string;
  timestampMs: number;
  text: string;
  images: CodexImagePart[];
}

export function parseCodexFiles(
  files: RawSessionFile[],
  imageUrls?: Map<string, string>,
  sourceLabel = 'Local Files',
): ParsedWorkspace {
  const indexMap = new Map<string, CodexIndexEntry>();
  const jsonlFiles: RawSessionFile[] = [];
  let hasIndex = false;

  for (const file of files) {
    const lowerName = getBaseName(file.relativePath || file.name).toLowerCase();
    if (lowerName === 'session_index.jsonl') {
      hasIndex = true;
      const parsed = parseSessionIndex(file.content);
      for (const [id, entry] of parsed.entries()) {
        indexMap.set(id, entry);
      }
      continue;
    }
    if (lowerName.endsWith('.jsonl')) {
      jsonlFiles.push(file);
    }
  }

  const sessionsMap = new Map<string, SessionAccumulator & { hasMainFile: boolean; memberIds: Set<string> }>();
  let ignoredLines = 0;

  const getOrCreate = (id: string): SessionAccumulator & { hasMainFile: boolean; memberIds: Set<string> } => {
    let existing = sessionsMap.get(id);
    if (!existing) {
      existing = {
        id,
        cwd: '',
        cliVersion: '',
        sourceLabel: '',
        isSubagent: false,
        hasMainFile: false,
        memberIds: new Set<string>([id]),
        messages: [],
        seenKeys: new Set<string>(),
        sourceFiles: new Set<string>(),
        metaTimestampMs: 0,
        metaTimestamp: '',
      };
      sessionsMap.set(id, existing);
    }
    return existing;
  };

  for (const file of jsonlFiles) {
    const displayFile = file.relativePath || file.name;
    const lines = file.content.split(/\r?\n/);

    let currentSessionId = '';
    let currentThreadId = '';
    const itemCompletedMessages: PendingTurn[] = [];
    const legacyEventMessages: PendingTurn[] = [];
    const responseItemMessages: PendingTurn[] = [];
    const topLevelMessages: PendingTurn[] = [];

    let hasFileMeta = false;
    let metaCwd = '';
    let metaCliVersion = '';
    let metaIsSubagent = false;
    let metaSourceLabel = '';
    let metaTimestamp = '';
    let metaTimestampMs = 0;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.charCodeAt(0) !== 123) {
        ignoredLines += 1;
        continue;
      }

      if (
        hasFileMeta &&
        line.indexOf('"session_meta"') === -1 &&
        line.indexOf('"UserMessage"') === -1 &&
        line.indexOf('"AgentMessage"') === -1 &&
        line.indexOf('"user_message"') === -1 &&
        line.indexOf('"agent_message"') === -1 &&
        line.indexOf('"assistant_message"') === -1 &&
        line.indexOf('"input_message"') === -1 &&
        line.indexOf('"output_message"') === -1 &&
        line.indexOf('"message"') === -1 &&
        line.indexOf('"role"') === -1
      ) {
        continue;
      }

      let record: Record<string, unknown> | null = null;
      try {
        record = asRecord(JSON.parse(line));
      } catch {
        ignoredLines += 1;
        continue;
      }

      if (!record) {
        ignoredLines += 1;
        continue;
      }

      const lineType = typeof record.type === 'string' ? record.type : '';
      const payload = asRecord(record.payload);
      const lineTimestamp = typeof record.timestamp === 'string' ? record.timestamp : '';
      const lineTimestampMs = parseTimestampMs(record.timestamp);

      // Very early Codex CLI sessions put metadata directly on an early line without a type wrapper.
      if (
        !lineType &&
        typeof record.id === 'string' &&
        record.id.trim() &&
        typeof record.role !== 'string' &&
        record.record_type !== 'message' &&
        record.content === undefined &&
        record.message === undefined &&
        !hasFileMeta
      ) {
        currentThreadId = record.id.trim();
        const metaTs = typeof record.timestamp === 'string' ? record.timestamp : '';
        hasFileMeta = true;
        metaCwd = typeof record.cwd === 'string' ? record.cwd : '';
        metaCliVersion = typeof record.cli_version === 'string' ? record.cli_version : '';
        metaIsSubagent = false;
        metaSourceLabel = 'cli';
        metaTimestamp = metaTs;
        metaTimestampMs = parseTimestampMs(metaTs);
        continue;
      }

      if (lineType === 'session_meta' && payload) {
        const sid = typeof payload.session_id === 'string' ? payload.session_id.trim() : '';
        const pid = typeof payload.id === 'string' ? payload.id.trim() : '';
        if (sid && !currentSessionId) currentSessionId = sid;
        if (pid && !currentThreadId) currentThreadId = pid;
        const sub = detectSubagent(payload.source);
        const metaTs =
          (typeof payload.timestamp === 'string' && payload.timestamp) || lineTimestamp;
        hasFileMeta = true;
        if (typeof payload.cwd === 'string' && payload.cwd) metaCwd = payload.cwd;
        if (typeof payload.cli_version === 'string' && payload.cli_version) metaCliVersion = payload.cli_version;
        if (sub.isSubagent) {
          metaIsSubagent = true;
          metaSourceLabel = sub.label;
        } else if (sub.label && !metaSourceLabel) {
          metaSourceLabel = sub.label;
        }
        if (metaTs && !metaTimestamp) metaTimestamp = metaTs;
        const parsedMetaTsMs = parseTimestampMs(metaTs);
        if (parsedMetaTsMs && !metaTimestampMs) metaTimestampMs = parsedMetaTsMs;
        continue;
      }

      if (lineType === 'event_msg' && payload) {
        const payloadType = typeof payload.type === 'string' ? payload.type : '';

        if (payloadType === 'item_completed') {
          const item = asRecord(payload.item);
          if (!item) continue;

          const itemType = typeof item.type === 'string' ? item.type : '';
          let role: MessageRole | null = null;
          if (itemType === 'UserMessage' || itemType === 'user_message') {
            role = 'user';
          } else if (itemType === 'AgentMessage' || itemType === 'agent_message' || itemType === 'assistant_message') {
            role = 'assistant';
          } else {
            continue;
          }

          const extracted = extractMessageParts(item.content, imageUrls);
          const text = extracted.text || extractSimpleText(item.text) || extractSimpleText(item.message);
          const images = [
            ...extracted.images,
            ...extractFallbackImages(item.images, imageUrls),
            ...extractFallbackImages(item.local_images, imageUrls),
          ];
          if (!text && images.length === 0) continue;

          const itemId = typeof item.id === 'string' ? item.id : '';
          const msgTs =
            (typeof item.timestamp === 'string' && item.timestamp) ||
            (typeof payload.timestamp === 'string' && payload.timestamp) ||
            lineTimestamp;
          const msgTsMs = parseTimestampMs(msgTs) || lineTimestampMs;

          itemCompletedMessages.push({
            itemId,
            role,
            timestamp: msgTs,
            timestampMs: msgTsMs,
            text,
            images,
          });
          continue;
        }

        if (
          payloadType === 'user_message' ||
          payloadType === 'agent_message' ||
          payloadType === 'assistant_message' ||
          payloadType === 'UserMessage' ||
          payloadType === 'AgentMessage'
        ) {
          const role: MessageRole =
            payloadType === 'user_message' || payloadType === 'UserMessage' ? 'user' : 'assistant';
          const extracted = extractMessageParts(payload.content, imageUrls);
          const text =
            extractSimpleText(payload.message) ||
            extractSimpleText(payload.text) ||
            extracted.text;
          const images = [
            ...extracted.images,
            ...extractFallbackImages(payload.images, imageUrls),
            ...extractFallbackImages(payload.local_images, imageUrls),
          ];
          if (!text && images.length === 0) continue;

          const msgTs =
            (typeof payload.timestamp === 'string' && payload.timestamp) || lineTimestamp;
          const msgTsMs = parseTimestampMs(msgTs) || lineTimestampMs;
          legacyEventMessages.push({
            itemId: typeof payload.id === 'string' ? payload.id : '',
            role,
            timestamp: msgTs,
            timestampMs: msgTsMs,
            text,
            images,
          });
          continue;
        }

        continue;
      }

      if (lineType === 'item.completed') {
        const item = asRecord(record.item);
        if (item) {
          const itemType = typeof item.type === 'string' ? item.type : '';
          const role: MessageRole | null =
            itemType === 'UserMessage' || itemType === 'user_message'
              ? 'user'
              : itemType === 'AgentMessage' || itemType === 'agent_message' || itemType === 'assistant_message'
                ? 'assistant'
                : null;
          if (role) {
            const extracted = extractMessageParts(item.content, imageUrls);
            const text = extractSimpleText(item.text) || extractSimpleText(item.message) || extracted.text;
            const images = [
              ...extracted.images,
              ...extractFallbackImages(item.images, imageUrls),
              ...extractFallbackImages(item.local_images, imageUrls),
            ];
            if (text || images.length > 0) {
              itemCompletedMessages.push({
                itemId: typeof item.id === 'string' ? item.id : '',
                role,
                timestamp: lineTimestamp,
                timestampMs: lineTimestampMs,
                text,
                images,
              });
            }
            continue;
          }
        }
      }

      if (
        lineType === 'user_message' ||
        lineType === 'agent_message' ||
        lineType === 'assistant_message' ||
        lineType === 'UserMessage' ||
        lineType === 'AgentMessage'
      ) {
        const role: MessageRole =
          lineType === 'user_message' || lineType === 'UserMessage' ? 'user' : 'assistant';
        const src = payload ?? record;
        const extracted = extractMessageParts(src.content, imageUrls);
        const text =
          extractSimpleText(src.message) ||
          extractSimpleText(src.text) ||
          extracted.text;
        const images = [
          ...extracted.images,
          ...extractFallbackImages(src.images, imageUrls),
          ...extractFallbackImages(src.local_images, imageUrls),
        ];
        if (text || images.length > 0) {
          legacyEventMessages.push({
            itemId: typeof src.id === 'string' ? src.id : '',
            role,
            timestamp: (typeof src.timestamp === 'string' && src.timestamp) || lineTimestamp,
            timestampMs: parseTimestampMs(src.timestamp) || lineTimestampMs,
            text,
            images,
          });
        }
        continue;
      }

      if (lineType === 'response_item' && payload) {
        const payloadType = typeof payload.type === 'string' ? payload.type.toLowerCase() : '';
        if (
          payloadType &&
          payloadType !== 'message' &&
          payloadType !== 'input_message' &&
          payloadType !== 'output_message'
        ) {
          continue;
        }
        let rawRole = typeof payload.role === 'string' ? payload.role.toLowerCase() : '';
        if (!rawRole) {
          if (payloadType === 'input_message') rawRole = 'user';
          else if (payloadType === 'output_message') rawRole = 'assistant';
        }
        if (rawRole !== 'user' && rawRole !== 'assistant') continue;
        const role: MessageRole = rawRole === 'user' ? 'user' : 'assistant';
        const extracted = extractMessageParts(payload.content ?? payload.text ?? payload.message, imageUrls);
        const text = extracted.text || extractSimpleText(payload.text) || extractSimpleText(payload.message);
        const images = [
          ...extracted.images,
          ...extractFallbackImages(payload.images, imageUrls),
          ...extractFallbackImages(payload.local_images, imageUrls),
        ];
        if (!text && images.length === 0) continue;
        if (role === 'user' && images.length === 0 && isInjectedPromptWrapper(text)) {
          continue;
        }
        const msgTs =
          (typeof payload.timestamp === 'string' && payload.timestamp) || lineTimestamp;
        const msgTsMs = parseTimestampMs(msgTs) || lineTimestampMs;
        responseItemMessages.push({
          itemId: typeof payload.id === 'string' ? payload.id : '',
          role,
          timestamp: msgTs,
          timestampMs: msgTsMs,
          text,
          images,
        });
        continue;
      }

      if (
        lineType === 'message' ||
        (!lineType && typeof record.role === 'string') ||
        record.record_type === 'message'
      ) {
        const rawRole = typeof record.role === 'string' ? record.role.toLowerCase() : '';
        if (rawRole !== 'user' && rawRole !== 'assistant') continue;
        const role: MessageRole = rawRole === 'user' ? 'user' : 'assistant';
        const extracted = extractMessageParts(record.content ?? record.text ?? record.message, imageUrls);
        const text = extracted.text || extractSimpleText(record.text) || extractSimpleText(record.message);
        const images = [
          ...extracted.images,
          ...extractFallbackImages(record.images, imageUrls),
          ...extractFallbackImages(record.local_images, imageUrls),
        ];
        if (!text && images.length === 0) continue;
        if (role === 'user' && images.length === 0 && isInjectedPromptWrapper(text)) {
          continue;
        }
        topLevelMessages.push({
          itemId: typeof record.id === 'string' ? record.id : '',
          role,
          timestamp: lineTimestamp,
          timestampMs: lineTimestampMs,
          text,
          images,
        });
      }
    }

    // Prefer clean event_msg streams; merge complementary event turns or fall back to
    // response_item / top-level messages when event streams are absent or incomplete.
    const fallbackTurns =
      responseItemMessages.length > 0 ? responseItemMessages : topLevelMessages;
    let pendingMessages: PendingTurn[];
    if (itemCompletedMessages.length > 0) {
      if (
        !hasBothRoles(itemCompletedMessages) &&
        legacyEventMessages.length > 0 &&
        !hasBothRoles(legacyEventMessages)
      ) {
        const hasItemUser = itemCompletedMessages.some((m) => m.role === 'user');
        const hasItemAssistant = itemCompletedMessages.some((m) => m.role === 'assistant');
        const complementary = legacyEventMessages.filter(
          (m) => (m.role === 'user' && !hasItemUser) || (m.role === 'assistant' && !hasItemAssistant),
        );
        pendingMessages = [...itemCompletedMessages, ...complementary];
      } else if (
        !hasBothRoles(itemCompletedMessages) &&
        hasBothRoles(legacyEventMessages) &&
        legacyEventMessages.length > itemCompletedMessages.length
      ) {
        pendingMessages = legacyEventMessages;
      } else if (
        !hasBothRoles(itemCompletedMessages) &&
        hasBothRoles(fallbackTurns) &&
        fallbackTurns.length > itemCompletedMessages.length
      ) {
        pendingMessages = fallbackTurns;
      } else {
        pendingMessages = itemCompletedMessages;
      }
    } else if (legacyEventMessages.length > 0) {
      pendingMessages =
        !hasBothRoles(legacyEventMessages) &&
        hasBothRoles(fallbackTurns) &&
        fallbackTurns.length > legacyEventMessages.length
          ? fallbackTurns
          : legacyEventMessages;
    } else {
      pendingMessages = fallbackTurns;
    }

    const isFileSubagent = metaIsSubagent;
    // Keep subagent logs isolated so they never collide with or hide a parent chat.
    const resolvedSessionId = isFileSubagent
      ? currentThreadId || currentSessionId || extractFallbackSessionId(file.name)
      : currentSessionId || currentThreadId || extractFallbackSessionId(file.name);

    const pathFallbackTs = extractFallbackTimestampFromPath(displayFile);
    if (!metaTimestampMs && pathFallbackTs.ms > 0) {
      metaTimestampMs = pathFallbackTs.ms;
      metaTimestamp = pathFallbackTs.iso;
    }

    if (!hasFileMeta && pendingMessages.length === 0) {
      continue;
    }

    const bucketKey = isFileSubagent ? `sub:${resolvedSessionId}` : `main:${resolvedSessionId}`;
    let acc = sessionsMap.get(bucketKey);
    if (!acc) {
      acc = getOrCreate(bucketKey);
      acc.id = resolvedSessionId;
      acc.memberIds = new Set<string>([resolvedSessionId]);
    }
    acc.sourceFiles.add(displayFile);
    if (currentThreadId) acc.memberIds.add(currentThreadId);
    if (!isFileSubagent && currentSessionId) acc.memberIds.add(currentSessionId);

    if (hasFileMeta || pathFallbackTs.ms > 0) {
      if (metaCwd && !acc.cwd) acc.cwd = metaCwd;
      if (metaCliVersion && !acc.cliVersion) acc.cliVersion = metaCliVersion;
      if (isFileSubagent) {
        if (!acc.hasMainFile) {
          acc.isSubagent = true;
          acc.sourceLabel = metaSourceLabel || 'subagent';
        }
      } else {
        acc.hasMainFile = true;
        acc.isSubagent = false;
        if (metaSourceLabel) {
          acc.sourceLabel = metaSourceLabel;
        }
      }
      if (metaTimestampMs && (!acc.metaTimestampMs || metaTimestampMs < acc.metaTimestampMs)) {
        acc.metaTimestampMs = metaTimestampMs;
        acc.metaTimestamp = metaTimestamp;
      }
    } else if (!isFileSubagent) {
      acc.hasMainFile = true;
    }

    for (let i = 0; i < pendingMessages.length; i += 1) {
      const msg = pendingMessages[i];
      const dedupeKey = msg.itemId
        ? `${msg.role}|${msg.itemId}|${msg.text}`
        : `${msg.role}|${msg.timestamp}|${msg.text}|${msg.images.map((img) => img.path).join(',')}`;
      if (acc.seenKeys.has(dedupeKey)) {
        continue;
      }
      acc.seenKeys.add(dedupeKey);
      acc.messages.push({
        id: msg.itemId || `${resolvedSessionId}-${acc.messages.length}-${i}`,
        role: msg.role,
        timestamp: msg.timestamp,
        timestampMs: msg.timestampMs,
        text: msg.text,
        images: msg.images,
        sourceFile: displayFile,
        partNumber: 1,
      });
    }
  }

  const sessions: CodexSession[] = [];
  let subagentCount = 0;

  for (const acc of sessionsMap.values()) {
    let indexEntry: CodexIndexEntry | undefined = indexMap.get(acc.id);
    if (!indexEntry) {
      for (const memberId of acc.memberIds) {
        const hit = indexMap.get(memberId);
        if (hit) {
          indexEntry = hit;
          break;
        }
      }
    }

    if (acc.messages.length === 0 && !indexEntry) {
      continue;
    }

    acc.messages.sort((a, b) => {
      if (a.timestampMs !== b.timestampMs) {
        return a.timestampMs - b.timestampMs;
      }
      return 0;
    });

    const partByFile = new Map<string, number>();
    let nextPart = 1;
    for (const msg of acc.messages) {
      let part = partByFile.get(msg.sourceFile);
      if (!part) {
        part = nextPart;
        partByFile.set(msg.sourceFile, part);
        nextPart += 1;
      }
      msg.partNumber = part;
    }
    const orderedSourceFiles = Array.from(partByFile.keys());
    for (const f of acc.sourceFiles) {
      if (!partByFile.has(f)) {
        orderedSourceFiles.push(f);
      }
    }

    const title = indexEntry?.thread_name || deriveFallbackTitle(acc.id, acc.messages);

    const firstMsg = acc.messages[0];
    const lastMsg = acc.messages[acc.messages.length - 1];
    const indexTsMs = indexEntry?.updated_at ? parseTimestampMs(indexEntry.updated_at) : 0;

    const firstTimestamp = firstMsg?.timestamp || acc.metaTimestamp || '';
    const firstTimestampMs = firstMsg?.timestampMs || acc.metaTimestampMs || 0;
    const lastTimestamp =
      lastMsg?.timestamp || indexEntry?.updated_at || acc.metaTimestamp || '';
    const lastTimestampMs =
      Math.max(lastMsg?.timestampMs || 0, indexTsMs, acc.metaTimestampMs || 0);

    if (acc.isSubagent) {
      subagentCount += 1;
    }

    sessions.push({
      id: acc.id,
      title,
      cwd: acc.cwd,
      cliVersion: acc.cliVersion,
      sourceLabel: acc.sourceLabel || (acc.isSubagent ? 'subagent' : 'cli'),
      isSubagent: acc.isSubagent,
      messages: acc.messages,
      firstTimestamp,
      lastTimestamp,
      firstTimestampMs,
      lastTimestampMs,
      sourceFiles: orderedSourceFiles,
      messageCount: acc.messages.length,
    });
  }

  sessions.sort((a, b) => {
    if (b.lastTimestampMs !== a.lastTimestampMs) {
      return b.lastTimestampMs - a.lastTimestampMs;
    }
    return a.title.localeCompare(b.title);
  });

  return {
    sessions,
    totalFiles: files.length,
    sessionFiles: jsonlFiles.length,
    subagentCount,
    ignoredLines,
    hasIndex,
    sourceLabel,
  };
}

export function formatShortPath(fullPath: string): string {
  if (!fullPath) return '—';
  const normalized = fullPath.replace(/\\/g, '/').replace(/\/+$/, '');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length <= 2) return normalized;
  return `${segments[segments.length - 2]}/${segments[segments.length - 1]}`;
}

export function formatDateTime(iso: string | number): string {
  const ms = typeof iso === 'number' ? iso : parseTimestampMs(iso);
  if (!ms) return '—';
  const date = new Date(ms);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hour}:${min}`;
}

export function formatTimeOnly(iso: string | number): string {
  const ms = typeof iso === 'number' ? iso : parseTimestampMs(iso);
  if (!ms) return '';
  const date = new Date(ms);
  const hour = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const sec = String(date.getSeconds()).padStart(2, '0');
  return `${hour}:${min}:${sec}`;
}

export function formatTimestampWithOffset(iso: string | number): string {
  const ms = typeof iso === 'number' ? iso : parseTimestampMs(iso);
  if (!ms) return '—';
  const date = new Date(ms);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const sec = String(date.getSeconds()).padStart(2, '0');
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = String(Math.floor(absMin / 60)).padStart(2, '0');
  const offM = String(absMin % 60).padStart(2, '0');
  return `${year}-${month}-${day} ${hour}:${min}:${sec} ${sign}${offH}${offM}`;
}

export function formatTimeSpan(firstMs: number, lastMs: number): string {
  if (!firstMs && !lastMs) return '—';
  if (!lastMs || lastMs <= firstMs) return formatDateTime(firstMs || lastMs);
  const start = new Date(firstMs);
  const end = new Date(lastMs);
  const sameDay =
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth() &&
    start.getDate() === end.getDate();

  if (sameDay) {
    const startClock = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
    const endClock = `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
    const dayStr = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    return `${dayStr} · ${startClock}–${endClock}`;
  }
  return `${formatDateTime(firstMs)} – ${formatDateTime(lastMs)}`;
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80);
  return cleaned || 'codex-transcript';
}

export function formatSessionMarkdown(session: CodexSession): string {
  const lines: string[] = [
    `# ${session.title}`,
    '',
    `- **Session ID:** \`${session.id}\``,
    `- **Workspace:** \`${session.cwd || 'N/A'}\``,
    `- **Messages:** ${session.messageCount}`,
    `- **Time Span:** ${formatTimeSpan(session.firstTimestampMs, session.lastTimestampMs)}`,
  ];

  if (session.cliVersion) {
    lines.push(`- **Codex CLI:** \`${session.cliVersion}\``);
  }
  if (session.sourceFiles.length > 0) {
    lines.push(`- **Source Files:** ${session.sourceFiles.map((f) => `\`${f}\``).join(', ')}`);
  }

  lines.push('', '---', '');

  for (const msg of session.messages) {
    const speaker = msg.role === 'user' ? 'USER' : 'CODEX';
    const time = formatDateTime(msg.timestampMs || msg.timestamp);
    lines.push(`### ${speaker}${time !== '—' ? ` · ${time}` : ''}`, '');
    if (msg.images.length > 0) {
      for (const img of msg.images) {
        lines.push(`> [Attached image: ${img.name}]`);
      }
      lines.push('');
    }
    if (msg.text) {
      lines.push(msg.text, '');
    }
    lines.push('---', '');
  }

  return lines.join('\n').trimEnd() + '\n';
}
