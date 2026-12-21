import {
  parseCodexFiles,
  type ParsedWorkspace,
  type RawSessionFile,
} from './codexParser';

interface DesktopWindow extends Window {
  __FOLIO_DESKTOP__?: boolean;
  __FOLIO_TOKEN__?: string;
}

interface DesktopSessionsResponse {
  sessionsDir: string;
  hasIndex: boolean;
  skippedLocked?: number;
  missingDir?: boolean;
  files: RawSessionFile[];
}

export function isDesktopApp(): boolean {
  if (typeof window !== 'undefined' && (window as DesktopWindow).__FOLIO_DESKTOP__ === true) {
    return true;
  }
  return import.meta.env.VITE_FOLIO_DESKTOP === '1';
}

export function getDesktopToken(): string {
  if (typeof window === 'undefined') return '';
  return (window as DesktopWindow).__FOLIO_TOKEN__ ?? '';
}

export function getDesktopImageUrl(localPath: string): string {
  const token = getDesktopToken();
  const params = new URLSearchParams();
  if (token) params.set('t', token);
  params.set('path', localPath);
  return `./api/image?${params.toString()}`;
}

export async function loadDesktopWorkspace(): Promise<{
  workspace: ParsedWorkspace;
  sessionsDir: string;
  skippedLocked: number;
  missingDir: boolean;
}> {
  const token = getDesktopToken();
  const query = token ? `?t=${encodeURIComponent(token)}` : '';
  const response = await fetch(`./api/sessions${query}`, {
    headers: token ? { 'X-Folio-Token': token } : undefined,
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Desktop bridge returned ${response.status}`);
  }
  const data = (await response.json()) as DesktopSessionsResponse;
  const parsed = parseCodexFiles(
    data.files ?? [],
    undefined,
    data.sessionsDir || '.codex/sessions',
  );

  if (token) {
    for (const session of parsed.sessions) {
      for (const msg of session.messages) {
        for (const img of msg.images) {
          if (img.path && !img.previewUrl && !/^https?:/i.test(img.path)) {
            img.previewUrl = getDesktopImageUrl(img.path);
          }
        }
      }
    }
  }

  return {
    workspace: parsed,
    sessionsDir: data.sessionsDir || '',
    skippedLocked: data.skippedLocked ?? 0,
    missingDir: Boolean(data.missingDir),
  };
}
