import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Archive,
  ChevronDown,
  ChevronUp,
  Download,
  FileDown,
  FileText,
  FolderOpen,
  Printer,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import {
  type CodexSession,
  formatDateTime,
  formatShortPath,
  formatSessionMarkdown,
  type ParsedWorkspace,
  type RawSessionFile,
  sanitizeFilename,
} from '../codexParser';
import { copyTextToClipboard } from '../contextMenuLayout';
import { formatSessionHtml } from '../htmlExport';
import transcriptPdfCss from '../shared/transcriptPdf.css?raw';
import { saveBlobWithPicker, saveTextFileWithPicker } from '../windowsLauncher';
import { createZipArchive } from '../zip';
import { ContextMenu, type ContextMenuEntry } from './ContextMenu';
import { SharpCheckbox, SharpSelect, type SharpSelectOption } from './Controls';
import { TranscriptDocument } from './TranscriptDocument';

type SortOrder = 'newest' | 'oldest' | 'messages';
type ZipFormat = 'md' | 'html';

const SORT_OPTIONS: SharpSelectOption<SortOrder>[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'messages', label: 'Most messages' },
];

const PAGE_SIZE_OPTIONS: SharpSelectOption<'letter' | 'a4'>[] = [
  { value: 'letter', label: 'Letter' },
  { value: 'a4', label: 'A4' },
];

const ZIP_FORMAT_OPTIONS: SharpSelectOption<ZipFormat>[] = [
  { value: 'md', label: 'Zip (.md)' },
  { value: 'html', label: 'Zip (.html)' },
];

interface WorkspaceViewProps {
  workspace: ParsedWorkspace | null;
  activeSessionId: string | null;
  hideSubagents: boolean;
  previewTone: 'paper' | 'dark';
  pageSize: 'letter' | 'a4';
  exportFilename: string;
  isDesktop?: boolean;
  isRefreshingDesktop?: boolean;
  desktopError?: string | null;
  desktopSkippedLocked?: number;
  desktopSessionsDir?: string;
  onSelectSession: (sessionId: string) => void;
  onToggleHideSubagents: () => void;
  onChangePreviewTone: (tone: 'paper' | 'dark') => void;
  onChangePageSize: (size: 'letter' | 'a4') => void;
  onChangeExportFilename: (value: string) => void;
  onLoadDemo: () => void;
  onImportFiles: (files: RawSessionFile[], imageUrls: Map<string, string>, label: string) => void;
  onRefreshDesktop?: () => void;
  onDownloadApp: () => void;
  onBackToLanding: () => void;
  onExportPdf: () => void;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|svg)$/i;

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (callback: (file: File) => void, errorCallback?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      callback: (entries: FileSystemEntryLike[]) => void,
      errorCallback?: (err: unknown) => void,
    ) => void;
  };
}

async function readAllDirectoryEntries(entry: FileSystemEntryLike): Promise<FileSystemEntryLike[]> {
  if (!entry.createReader) return [];
  const reader = entry.createReader();
  const collected: FileSystemEntryLike[] = [];

  while (true) {
    const batch = await new Promise<FileSystemEntryLike[]>((resolve) => {
      reader.readEntries(
        (entries) => resolve(entries),
        () => resolve([]),
      );
    });
    if (batch.length === 0) break;
    collected.push(...batch);
  }

  return collected;
}

async function collectEntries(
  entry: FileSystemEntryLike,
  prefix: string,
  out: Array<{ file: File; relativePath: string }>,
): Promise<void> {
  const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (entry.isFile && entry.file) {
    const file = await new Promise<File | null>((resolve) => {
      entry.file!(
        (f) => resolve(f),
        () => resolve(null),
      );
    });
    if (file) {
      out.push({ file, relativePath: rel });
    }
    return;
  }
  if (entry.isDirectory) {
    const children = await readAllDirectoryEntries(entry);
    for (const child of children) {
      await collectEntries(child, rel, out);
    }
  }
}

async function extractImportPayload(
  items: Array<{ file: File; relativePath: string }>,
): Promise<{ rawFiles: RawSessionFile[]; imageUrls: Map<string, string> }> {
  const rawFiles: RawSessionFile[] = [];
  const imageUrls = new Map<string, string>();

  for (const { file, relativePath } of items) {
    const normalizedPath = relativePath.replace(/\\/g, '/');
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.jsonl')) {
      const content = await file.text();
      rawFiles.push({
        name: file.name,
        relativePath: normalizedPath,
        content,
      });
      continue;
    }

    if (IMAGE_EXT_RE.test(lowerName) || file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      imageUrls.set(normalizedPath.toLowerCase(), url);
      imageUrls.set(lowerName, url);
    }
  }

  return { rawFiles, imageUrls };
}

interface SessionSearchEntry {
  metaLower: string;
  msgLowers: string[];
}

function countQueryHits(entry: SessionSearchEntry | undefined, lowerQuery: string): number {
  if (!entry) return 0;
  let hits = 0;
  const qLen = lowerQuery.length;
  for (let i = 0; i < entry.msgLowers.length; i += 1) {
    const lower = entry.msgLowers[i];
    let idx = 0;
    while ((idx = lower.indexOf(lowerQuery, idx)) !== -1) {
      hits += 1;
      idx += qLen;
    }
  }
  return hits;
}

interface WorkspaceMenuState {
  x: number;
  y: number;
  entries: ContextMenuEntry[];
}

function setReactInputValue(
  input: HTMLInputElement,
  nextValue: string,
  caretStart: number,
  caretEnd: number,
) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) {
    setter.call(input, nextValue);
  } else {
    input.value = nextValue;
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
  input.setSelectionRange(caretStart, caretEnd);
}

export function WorkspaceView({
  workspace,
  activeSessionId,
  hideSubagents,
  previewTone,
  pageSize,
  exportFilename,
  isDesktop = false,
  isRefreshingDesktop = false,
  desktopError = null,
  desktopSkippedLocked = 0,
  desktopSessionsDir = '',
  onSelectSession,
  onToggleHideSubagents,
  onChangePreviewTone,
  onChangePageSize,
  onChangeExportFilename,
  onLoadDemo,
  onImportFiles,
  onRefreshDesktop,
  onDownloadApp,
  onBackToLanding,
  onExportPdf,
}: WorkspaceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [zipFormat, setZipFormat] = useState<ZipFormat>('html');
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusExpanded, setStatusExpanded] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(320);
  const [contextMenu, setContextMenu] = useState<WorkspaceMenuState | null>(null);

  const dragDepthRef = useRef(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const resizingRef = useRef(false);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Prune selection when workspace changes.
  useEffect(() => {
    if (!workspace) {
      setSelectedIds(new Set());
      return;
    }
    const validIds = new Set(workspace.sessions.map((s) => s.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [workspace]);

  const hasSearchQuery = deferredSearchQuery.trim().length > 0;

  const searchIndex = useMemo(() => {
    const index = new Map<string, SessionSearchEntry>();
    if (!workspace || !hasSearchQuery) return index;
    for (const session of workspace.sessions) {
      const msgLowers: string[] = [];
      for (const msg of session.messages) {
        if (msg.text) {
          msgLowers.push(msg.text.toLowerCase());
        }
      }
      index.set(session.id, {
        metaLower: `${session.title}\n${session.id}\n${session.cwd}`.toLowerCase(),
        msgLowers,
      });
    }
    return index;
  }, [workspace, hasSearchQuery]);

  const filteredSessions = useMemo(() => {
    if (!workspace) return [];
    const query = deferredSearchQuery.trim().toLowerCase();
    const matched: Array<{ session: CodexSession; bodyHits: number }> = [];

    for (const session of workspace.sessions) {
      if (hideSubagents && session.isSubagent) continue;
      if (!query) {
        matched.push({ session, bodyHits: 0 });
        continue;
      }
      const entry = searchIndex.get(session.id);
      const metaMatch = entry ? entry.metaLower.includes(query) : false;
      const bodyHits = countQueryHits(entry, query);
      if (metaMatch || bodyHits > 0) {
        matched.push({ session, bodyHits });
      }
    }

    matched.sort((a, b) => {
      if (sortOrder === 'oldest') {
        if (a.session.lastTimestampMs !== b.session.lastTimestampMs) {
          return a.session.lastTimestampMs - b.session.lastTimestampMs;
        }
        return a.session.title.localeCompare(b.session.title);
      }
      if (sortOrder === 'messages') {
        if (b.session.messageCount !== a.session.messageCount) {
          return b.session.messageCount - a.session.messageCount;
        }
        return b.session.lastTimestampMs - a.session.lastTimestampMs;
      }
      if (b.session.lastTimestampMs !== a.session.lastTimestampMs) {
        return b.session.lastTimestampMs - a.session.lastTimestampMs;
      }
      return a.session.title.localeCompare(b.session.title);
    });

    return matched;
  }, [workspace, searchIndex, hideSubagents, deferredSearchQuery, sortOrder]);

  const visibleSessions = useMemo(
    () => filteredSessions.map((item) => item.session),
    [filteredSessions],
  );

  const activeSession = useMemo(() => {
    if (!workspace) return null;
    if (activeSessionId) {
      const exact = workspace.sessions.find((s) => s.id === activeSessionId);
      if (exact && (!hideSubagents || !exact.isSubagent)) return exact;
    }
    return visibleSessions[0] ?? null;
  }, [workspace, activeSessionId, hideSubagents, visibleSessions]);

  const activeParts = useMemo(() => {
    if (!activeSession || activeSession.sourceFiles.length <= 1) return [];
    const seen = new Set<number>();
    const parts: number[] = [];
    for (const msg of activeSession.messages) {
      if (!seen.has(msg.partNumber)) {
        seen.add(msg.partNumber);
        parts.push(msg.partNumber);
      }
    }
    return parts.length > 1 ? parts : [];
  }, [activeSession]);

  const hiddenSubagentCount = useMemo(() => {
    if (!workspace || !hideSubagents) return 0;
    return workspace.subagentCount;
  }, [workspace, hideSubagents]);

  const selectedVisibleCount = useMemo(
    () => visibleSessions.filter((s) => selectedIds.has(s.id)).length,
    [visibleSessions, selectedIds],
  );

  const allVisibleSelected =
    visibleSessions.length > 0 && selectedVisibleCount === visibleSessions.length;

  const toggleSessionSelected = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const s of visibleSessions) next.delete(s.id);
      } else {
        for (const s of visibleSessions) next.add(s.id);
      }
      return next;
    });
  };

  const handleJumpToPart = (partNumber: number) => {
    const scroller = previewScrollRef.current;
    if (!scroller) return;
    const target = scroller.querySelector(`#transcript-part-${partNumber}`);
    if (target instanceof HTMLElement) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const processFileList = useCallback(
    async (items: Array<{ file: File; relativePath: string }>, label: string) => {
      if (items.length === 0) return;
      setIsImporting(true);
      setImportError(null);
      try {
        const { rawFiles, imageUrls } = await extractImportPayload(items);
        if (rawFiles.length === 0) {
          for (const url of imageUrls.values()) {
            URL.revokeObjectURL(url);
          }
          setImportError('No .jsonl session files were found in the selection.');
          return;
        }
        onImportFiles(rawFiles, imageUrls, label);
        showNotice(`Decoded ${rawFiles.length} file${rawFiles.length === 1 ? '' : 's'} locally.`);
      } catch {
        setImportError('Could not read the selected files. Try dropping a .jsonl file directly.');
      } finally {
        setIsImporting(false);
      }
    },
    [onImportFiles, showNotice],
  );

  const handleFolderPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const mapped = Array.from(files).map((file) => ({
      file,
      relativePath:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    }));
    const firstRoot = mapped[0]?.relativePath.split('/')[0] || 'Selected folder';
    await processFileList(mapped, firstRoot);
    if (folderInputRef.current) folderInputRef.current.value = '';
  };

  const handleFilePick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const mapped = Array.from(files).map((file) => ({ file, relativePath: file.name }));
    const label = mapped.length === 1 ? mapped[0].file.name : `${mapped.length} files`;
    await processFileList(mapped, label);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    if (dragDepthRef.current === 1) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    const collected: Array<{ file: File; relativePath: string }> = [];
    const dataItems = e.dataTransfer.items;

    if (dataItems && dataItems.length > 0) {
      let usedEntries = false;
      for (const item of Array.from(dataItems)) {
        const entryFn = (item as DataTransferItem & {
          webkitGetAsEntry?: () => FileSystemEntryLike | null;
        }).webkitGetAsEntry;
        if (typeof entryFn === 'function') {
          const entry = entryFn.call(item);
          if (entry) {
            usedEntries = true;
            await collectEntries(entry, '', collected);
          }
        }
      }
      if (!usedEntries) {
        for (const file of Array.from(e.dataTransfer.files)) {
          collected.push({ file, relativePath: file.name });
        }
      }
    } else if (e.dataTransfer.files.length > 0) {
      for (const file of Array.from(e.dataTransfer.files)) {
        collected.push({ file, relativePath: file.name });
      }
    }

    await processFileList(collected, 'Dropped files');
  };

  const handleResizeStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    resizingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleResizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizingRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nextWidth = Math.min(Math.max(e.clientX - rect.left, 250), Math.min(540, rect.width - 340));
    setSidebarWidth(nextWidth);
  };

  const handleResizeEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizingRef.current) return;
    resizingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const handleExportMarkdown = async () => {
    if (!activeSession) return;
    const content = formatSessionMarkdown(activeSession);
    const baseName = sanitizeFilename(exportFilename || activeSession.title);
    const result = await saveTextFileWithPicker(
      `${baseName}.md`,
      content,
      'text/markdown',
      'Markdown Document',
      '.md',
    );
    if (result === 'saved') {
      showNotice(`Saved ${baseName}.md`);
    }
  };

  const handleBatchExportZip = async () => {
    const targets =
      selectedVisibleCount > 0
        ? visibleSessions.filter((s) => selectedIds.has(s.id))
        : visibleSessions;
    if (targets.length === 0) return;

    const usedNames = new Map<string, number>();
    const entries = targets.map((session) => {
      const base = sanitizeFilename(session.title);
      const count = usedNames.get(base) ?? 0;
      usedNames.set(base, count + 1);
      const uniqueBase = count === 0 ? base : `${base}-${count + 1}`;
      const ext = zipFormat === 'md' ? 'md' : 'html';
      const content =
        zipFormat === 'md'
          ? formatSessionMarkdown(session)
          : formatSessionHtml(session, transcriptPdfCss, pageSize);
      return {
        name: `${uniqueBase}.${ext}`,
        content,
        date: session.lastTimestampMs ? new Date(session.lastTimestampMs) : new Date(),
      };
    });

    const bytes = createZipArchive(entries);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: 'application/zip' });
    const zipName = `codex-transcripts-${zipFormat}-${entries.length}.zip`;
    const result = await saveBlobWithPicker(
      zipName,
      blob,
      'application/zip',
      'ZIP Archive',
      '.zip',
    );
    if (result === 'saved') {
      showNotice(`Exported ${entries.length} chat${entries.length === 1 ? '' : 's'} to ${zipName}`);
    }
  };

  const handleSessionContextMenu = (
    e: ReactMouseEvent<HTMLDivElement>,
    session: CodexSession,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const isActive = activeSession?.id === session.id;
    const isSelected = selectedIds.has(session.id);

    const entries: ContextMenuEntry[] = [];
    if (!isActive) {
      entries.push({
        id: 'open-session',
        label: 'Open Chat',
        onSelect: () => onSelectSession(session.id),
      });
    }
    entries.push({
      id: 'toggle-select',
      label: isSelected ? 'Deselect from Batch' : 'Select for Batch',
      onSelect: () => toggleSessionSelected(session.id, !isSelected),
    });
    entries.push({ type: 'separator', id: 'sep-row-1' });
    if (isActive) {
      entries.push({
        id: 'export-pdf-row',
        label: 'Export PDF',
        hint: 'Ctrl+P',
        onSelect: onExportPdf,
      });
    }
    entries.push({
      id: 'export-md-row',
      label: 'Export Markdown',
      onSelect: () => {
        const content = formatSessionMarkdown(session);
        const baseName = sanitizeFilename(session.title);
        void saveTextFileWithPicker(
          `${baseName}.md`,
          content,
          'text/markdown',
          'Markdown Document',
          '.md',
        ).then((res) => {
          if (res === 'saved') showNotice(`Saved ${baseName}.md`);
        });
      },
    });
    entries.push({ type: 'separator', id: 'sep-row-2' });
    entries.push({
      id: 'copy-session-id',
      label: 'Copy Session ID',
      onSelect: () => {
        void copyTextToClipboard(session.id).then((ok) => {
          if (ok) showNotice('Copied session ID');
        });
      },
    });
    if (session.cwd) {
      entries.push({
        id: 'copy-cwd',
        label: 'Copy Workspace Path',
        onSelect: () => {
          void copyTextToClipboard(session.cwd).then((ok) => {
            if (ok) showNotice('Copied workspace path');
          });
        },
      });
    }

    setContextMenu({ x: e.clientX, y: e.clientY, entries });
  };

  const handleWorkspaceContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();

    const target = e.target;
    if (target instanceof HTMLInputElement) {
      const selStart = target.selectionStart ?? target.value.length;
      const selEnd = target.selectionEnd ?? target.value.length;
      const selected = target.value.slice(selStart, selEnd);
      const hasSel = selected.length > 0;

      const entries: ContextMenuEntry[] = [
        {
          id: 'input-cut',
          label: 'Cut',
          hint: 'Ctrl+X',
          disabled: !hasSel,
          onSelect: () => {
            void copyTextToClipboard(selected).then((ok) => {
              if (!ok) return;
              const next = target.value.slice(0, selStart) + target.value.slice(selEnd);
              setReactInputValue(target, next, selStart, selStart);
            });
          },
        },
        {
          id: 'input-copy',
          label: 'Copy',
          hint: 'Ctrl+C',
          disabled: !hasSel,
          onSelect: () => {
            void copyTextToClipboard(selected);
          },
        },
        {
          id: 'input-paste',
          label: 'Paste',
          hint: 'Ctrl+V',
          onSelect: () => {
            if (!navigator.clipboard?.readText) {
              showNotice('Clipboard paste unavailable — press Ctrl+V');
              return;
            }
            void navigator.clipboard.readText().then(
              (clip) => {
                const next = target.value.slice(0, selStart) + clip + target.value.slice(selEnd);
                const caret = selStart + clip.length;
                setReactInputValue(target, next, caret, caret);
              },
              () => {
                showNotice('Clipboard paste blocked — press Ctrl+V');
              },
            );
          },
        },
        { type: 'separator', id: 'sep-input' },
        {
          id: 'input-select-all',
          label: 'Select All',
          hint: 'Ctrl+A',
          disabled: target.value.length === 0,
          onSelect: () => {
            target.focus();
            target.select();
          },
        },
        {
          id: 'input-clear',
          label: 'Clear',
          disabled: target.value.length === 0,
          onSelect: () => {
            setReactInputValue(target, '', 0, 0);
          },
        },
      ];

      setContextMenu({ x: e.clientX, y: e.clientY, entries });
      return;
    }

    const selectionText = window.getSelection()?.toString() ?? '';
    const entries: ContextMenuEntry[] = [];

    if (selectionText.trim().length > 0) {
      entries.push({
        id: 'copy-selection',
        label: 'Copy',
        hint: 'Ctrl+C',
        onSelect: () => {
          void copyTextToClipboard(selectionText).then((ok) => {
            if (ok) showNotice('Copied selection');
          });
        },
      });
      entries.push({ type: 'separator', id: 'sep-copy' });
    }

    if (activeSession) {
      entries.push({
        id: 'select-transcript',
        label: 'Select Transcript',
        onSelect: () => {
          const article = previewScrollRef.current?.querySelector('article');
          if (!article) return;
          const range = document.createRange();
          range.selectNodeContents(article);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        },
      });
      entries.push({
        id: 'ctx-export-pdf',
        label: 'Export PDF',
        hint: 'Ctrl+P',
        onSelect: onExportPdf,
      });
      entries.push({
        id: 'ctx-export-md',
        label: 'Export Markdown',
        onSelect: () => {
          void handleExportMarkdown();
        },
      });
      entries.push({ type: 'separator', id: 'sep-view' });
      entries.push({
        id: 'ctx-toggle-tone',
        label: previewTone === 'paper' ? 'Switch to Dark View' : 'Switch to PDF Preview',
        onSelect: () => onChangePreviewTone(previewTone === 'paper' ? 'dark' : 'paper'),
      });
      entries.push({
        id: 'ctx-size-letter',
        label: 'Page Size: US Letter',
        checked: pageSize === 'letter',
        onSelect: () => onChangePageSize('letter'),
      });
      entries.push({
        id: 'ctx-size-a4',
        label: 'Page Size: A4',
        checked: pageSize === 'a4',
        onSelect: () => onChangePageSize('a4'),
      });
      entries.push({ type: 'separator', id: 'sep-subagents' });
    }

    entries.push({
      id: 'ctx-hide-subagents',
      label: 'Hide Subagents',
      checked: hideSubagents,
      onSelect: onToggleHideSubagents,
    });
    entries.push({ type: 'separator', id: 'sep-source' });

    if (isDesktop && onRefreshDesktop) {
      entries.push({
        id: 'ctx-refresh',
        label: 'Refresh Sessions',
        onSelect: onRefreshDesktop,
      });
    } else {
      entries.push({
        id: 'ctx-demo',
        label: 'Load Demo Chat',
        onSelect: onLoadDemo,
      });
    }

    entries.push({
      id: 'ctx-browse-folder',
      label: 'Browse Folder...',
      onSelect: () => folderInputRef.current?.click(),
    });
    entries.push({
      id: 'ctx-import-jsonl',
      label: 'Import .jsonl...',
      onSelect: () => fileInputRef.current?.click(),
    });

    setContextMenu({ x: e.clientX, y: e.clientY, entries });
  };

  return (
    <div
      className="no-print min-h-dvh md:h-dvh w-full bg-black text-white p-0 md:p-2 flex flex-col overflow-x-hidden"
      onContextMenu={handleWorkspaceContextMenu}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={(e) => {
        void handleDrop(e);
      }}
    >
      <input
        ref={folderInputRef}
        type="file"
        className="hidden"
        multiple
        webkitdirectory=""
        onChange={(e) => {
          void handleFolderPick(e.target.files);
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        multiple
        accept=".jsonl,image/*"
        onChange={(e) => {
          void handleFilePick(e.target.files);
        }}
      />

      <div
        className={`relative flex-1 min-h-0 flex flex-col border bg-black transition-colors duration-150 ${
          isDragging ? 'border-white' : 'border-neutral-800'
        }`}
      >
        {isDragging ? (
          <div className="pointer-events-none absolute inset-0 z-40 bg-black/85 border border-white flex flex-col items-center justify-center p-6 text-center">
            <Upload className="w-6 h-6 text-white mb-3" strokeWidth={1.5} />
            <p className="text-sm font-medium text-white tracking-wide">
              Drop Codex sessions folder, .jsonl files, or images
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-neutral-400">
              Processed 100% locally in your browser
            </p>
          </div>
        ) : null}

        {/* Top Header Bar */}
        <header className="border-b border-neutral-800 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 bg-black shrink-0">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={isDesktop ? onRefreshDesktop : onBackToLanding}
              className="font-editorial text-2xl leading-none font-normal text-white hover:text-neutral-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={isDesktop ? 'Refresh Folio sessions' : 'Folio home'}
            >
              Folio
            </button>
            {!isDesktop ? (
              <div className="flex items-center gap-3 text-[11px] text-neutral-400 border-l border-neutral-800 pl-3">
                <button
                  type="button"
                  onClick={onDownloadApp}
                  className="hover:text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" strokeWidth={1.6} />
                  <span>Download App</span>
                </button>
                <button
                  type="button"
                  onClick={onBackToLanding}
                  className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Website
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isDesktop && onRefreshDesktop ? (
              <button
                type="button"
                onClick={onRefreshDesktop}
                disabled={isRefreshingDesktop}
                className="h-8 px-2.5 border border-neutral-800 bg-black text-xs text-neutral-200 hover:border-neutral-500 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshingDesktop ? 'animate-spin' : ''}`}
                  strokeWidth={1.6}
                />
                <span>Refresh</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onLoadDemo}
                className="h-8 px-2.5 border border-neutral-800 bg-black text-xs text-neutral-200 hover:border-neutral-500 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Demo Chat
              </button>
            )}
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="h-8 px-2.5 border border-neutral-800 bg-black text-xs text-neutral-200 hover:border-neutral-500 hover:text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>Browse Folder</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-2.5 border border-neutral-800 bg-black text-xs text-neutral-200 hover:border-neutral-500 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              .jsonl
            </button>
            <SharpCheckbox
              checked={hideSubagents}
              onChange={() => onToggleHideSubagents()}
              label={
                hiddenSubagentCount > 0
                  ? `Hide Subagents (${hiddenSubagentCount})`
                  : 'Hide Subagents'
              }
              bordered
            />
            <button
              type="button"
              onClick={() => {
                void handleExportMarkdown();
              }}
              disabled={!activeSession}
              className="h-8 px-2.5 border border-neutral-800 bg-black text-xs text-neutral-200 hover:border-neutral-500 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>Export Markdown</span>
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              disabled={!activeSession}
              className="h-8 px-3 border border-white bg-white text-black text-xs font-medium hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" strokeWidth={1.7} />
              <span>Export PDF</span>
            </button>
          </div>
        </header>

        {/* Split-Pane Body */}
        <div
          ref={containerRef}
          className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden"
        >
          {/* Left Pane: Chat List */}
          <aside
            className="w-full md:w-[var(--pane-w)] shrink-0 border-b md:border-b-0 md:border-r border-neutral-800 flex flex-col min-h-[240px] max-h-[46vh] md:max-h-none md:min-h-0 bg-black"
            ref={(el) => {
              if (el) {
                el.style.setProperty('--pane-w', `${sidebarWidth}px`);
              }
            }}
          >
            {/* Search & Sort Controls */}
            <div className="p-2.5 border-b border-neutral-800 shrink-0 space-y-2">
              <div className="relative flex items-center">
                <Search
                  className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 pointer-events-none"
                  strokeWidth={1.6}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search titles, IDs, or messages..."
                  aria-label="Filter sessions"
                  className="w-full h-8 pl-8 pr-2.5 border border-neutral-800 bg-black text-xs text-white placeholder:text-neutral-600 focus:border-neutral-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <SharpSelect
                  value={sortOrder}
                  options={SORT_OPTIONS}
                  onChange={setSortOrder}
                  ariaLabel="Sort sessions"
                  size="sm"
                  className="w-[126px]"
                />
                {visibleSessions.length > 0 ? (
                  <SharpCheckbox
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    label={
                      selectedVisibleCount > 0
                        ? `${selectedVisibleCount} selected`
                        : 'Select all'
                    }
                    className="font-mono text-[10.5px] text-neutral-400 hover:text-white"
                  />
                ) : null}
              </div>
            </div>

            {/* Session Rows */}
            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-neutral-900">
              {isImporting || (isRefreshingDesktop && !workspace) ? (
                <div className="p-4 text-xs text-neutral-400 font-mono break-all">
                  {isRefreshingDesktop
                    ? `Scanning ${desktopSessionsDir || '.codex/sessions'}...`
                    : 'Parsing .jsonl session files...'}
                </div>
              ) : importError || desktopError ? (
                <div className="p-4 text-xs text-neutral-300 space-y-2">
                  <p>{importError || desktopError}</p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-3 border border-neutral-700 bg-black text-xs text-white hover:bg-white hover:text-black transition-colors cursor-pointer"
                  >
                    Select .jsonl files
                  </button>
                </div>
              ) : !workspace ? (
                <div className="p-5 space-y-3">
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    Drop your <span className="font-mono text-white">.codex/sessions</span> folder or individual <span className="font-mono text-white">.jsonl</span> files anywhere in this window.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onLoadDemo}
                      className="h-8 px-3 border border-neutral-700 bg-black text-xs text-white hover:bg-white hover:text-black transition-colors cursor-pointer"
                    >
                      Load Demo Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="h-8 px-3 border border-neutral-800 bg-black text-xs text-neutral-300 hover:border-neutral-500 hover:text-white transition-colors cursor-pointer"
                    >
                      Browse Folder
                    </button>
                  </div>
                </div>
              ) : filteredSessions.length === 0 ? (
                <div className="p-5 text-xs text-neutral-400 leading-relaxed">
                  {searchQuery
                    ? 'No sessions match your search query.'
                    : hideSubagents && workspace.subagentCount > 0
                      ? `All ${workspace.subagentCount} loaded session${workspace.subagentCount === 1 ? ' is a' : 's are'} subagent log${workspace.subagentCount === 1 ? '' : 's'}. Uncheck Hide Subagents to view.`
                      : 'No user or Codex messages were found in the imported files.'}
                </div>
              ) : (
                filteredSessions.map(({ session, bodyHits }) => {
                  const isActive = activeSession?.id === session.id;
                  const isSelected = selectedIds.has(session.id);
                  return (
                    <div
                      key={session.id}
                      onContextMenu={(e) => handleSessionContextMenu(e, session)}
                      className={`cv-row flex items-start gap-2.5 px-3 py-2.5 transition-colors ${
                        isActive
                          ? 'bg-neutral-900 text-white'
                          : 'bg-black text-neutral-300 hover:bg-neutral-950 hover:text-white'
                      }`}
                    >
                      <div className="pt-0.5 shrink-0">
                        <SharpCheckbox
                          checked={isSelected}
                          onChange={(checked) => toggleSessionSelected(session.id, checked)}
                          ariaLabel={`Select ${session.title}`}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectSession(session.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer block"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[12.5px] font-medium leading-snug line-clamp-2">
                            {session.title}
                          </span>
                          <span className="font-mono text-[11px] text-neutral-500 tabular-nums shrink-0 mt-0.5">
                            {session.messageCount}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10.5px] text-neutral-500">
                          <span className="truncate" title={session.cwd || undefined}>
                            {formatShortPath(session.cwd)}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            {formatDateTime(session.lastTimestampMs || session.lastTimestamp)}
                          </span>
                        </div>
                        {(session.isSubagent || bodyHits > 0) ? (
                          <div className="mt-1 flex items-center gap-2 font-mono text-[10px]">
                            {session.isSubagent ? (
                              <span className="uppercase tracking-[0.08em] text-neutral-400">
                                {session.sourceLabel}
                              </span>
                            ) : null}
                            {bodyHits > 0 ? (
                              <span className="text-neutral-300 tabular-nums">
                                {bodyHits} {bodyHits === 1 ? 'hit' : 'hits'}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Batch ZIP Export Footer */}
            {visibleSessions.length > 0 ? (
              <div className="p-2 border-t border-neutral-800 bg-black shrink-0 flex items-center gap-1.5">
                <SharpSelect
                  value={zipFormat}
                  options={ZIP_FORMAT_OPTIONS}
                  onChange={setZipFormat}
                  ariaLabel="Batch export format"
                  size="sm"
                  placement="up"
                  className="w-[122px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    void handleBatchExportZip();
                  }}
                  className="h-7 px-2.5 flex-1 min-w-0 border border-neutral-700 bg-black font-mono text-[11px] text-white hover:bg-white hover:text-black transition-colors whitespace-nowrap truncate flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Archive className="w-3 h-3 shrink-0" strokeWidth={1.6} />
                  <span>
                    Export {selectedVisibleCount > 0 ? selectedVisibleCount : visibleSessions.length} Zip
                  </span>
                </button>
              </div>
            ) : null}
          </aside>

          {/* Resizable Divider */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize session list"
            tabIndex={0}
            onPointerDown={handleResizeStart}
            onPointerMove={handleResizeMove}
            onPointerUp={handleResizeEnd}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setSidebarWidth((w) => Math.max(250, w - 20));
              if (e.key === 'ArrowRight') setSidebarWidth((w) => Math.min(540, w + 20));
            }}
            className="hidden md:flex w-[5px] shrink-0 -mx-[2px] z-10 cursor-col-resize items-center justify-center group hover:bg-neutral-800/70 transition-colors"
          >
            <div className="w-px h-full bg-transparent group-hover:bg-neutral-500 transition-colors" />
          </div>

          {/* Right Pane: Decoded Chat & PDF Preview */}
          <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#0a0a0a]">
            {activeSession ? (
              <>
                <div className="border-b border-neutral-800 bg-black px-3 sm:px-5 py-2 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 sm:gap-4 shrink-0">
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex border border-neutral-800 shrink-0">
                      <button
                        type="button"
                        onClick={() => onChangePreviewTone('paper')}
                        className={`h-7 px-2.5 text-[11px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          previewTone === 'paper'
                            ? 'bg-white text-black font-medium'
                            : 'bg-black text-neutral-400 hover:text-white'
                        }`}
                      >
                        PDF Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangePreviewTone('dark')}
                        className={`h-7 px-2.5 text-[11px] border-l border-neutral-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          previewTone === 'dark'
                            ? 'bg-white text-black font-medium'
                            : 'bg-black text-neutral-400 hover:text-white'
                        }`}
                      >
                        Dark View
                      </button>
                    </div>

                    <SharpSelect
                      value={pageSize}
                      options={PAGE_SIZE_OPTIONS}
                      onChange={onChangePageSize}
                      ariaLabel="PDF page size"
                      size="sm"
                      className="w-[96px]"
                    />
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 sm:min-w-[260px] sm:max-w-[400px] min-w-0">
                    <label
                      htmlFor="pdf-filename-input"
                      className="text-[11px] text-neutral-500 whitespace-nowrap shrink-0"
                    >
                      PDF name
                    </label>
                    <div className="flex items-center w-full min-w-0 flex-1 border border-neutral-800 bg-black focus-within:border-neutral-500 overflow-hidden">
                      <input
                        id="pdf-filename-input"
                        type="text"
                        value={exportFilename}
                        onChange={(e) => onChangeExportFilename(e.target.value)}
                        placeholder="codex-transcript"
                        className="h-7 px-2 min-w-0 w-full flex-1 bg-transparent text-[11px] font-mono text-white focus:outline-none"
                      />
                      <span className="pr-2 font-mono text-[11px] text-neutral-500 shrink-0 select-none">
                        .pdf
                      </span>
                    </div>
                  </div>
                </div>

                {/* Preview Canvas */}
                <div
                  ref={previewScrollRef}
                  className={`flex-1 min-h-0 overflow-y-auto px-3 py-5 sm:px-6 sm:py-6 ${
                    previewTone === 'paper' ? 'bg-[#121212] paper-scrollbar' : 'bg-black'
                  }`}
                >
                  <div
                    className={`mb-3 mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 font-mono ${
                      previewTone === 'dark'
                        ? 'max-w-[880px] px-4 sm:px-6'
                        : pageSize === 'a4'
                          ? 'max-w-[794px]'
                          : 'max-w-[816px]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex items-center gap-1.5">
                        <FileText className="w-3 h-3" strokeWidth={1.6} />
                        <span>
                          {previewTone === 'paper'
                            ? `Print preview (${pageSize === 'a4' ? 'A4' : 'US Letter'})`
                            : 'Dark reader view'}
                        </span>
                      </span>

                      {activeParts.length > 1 ? (
                        <nav aria-label="Jump to transcript part" className="flex items-center gap-1.5">
                          <span className="text-neutral-600">·</span>
                          <span>Jump:</span>
                          {activeParts.map((partNum, idx) => (
                            <span key={partNum} className="inline-flex items-center gap-1.5">
                              {idx > 0 ? <span className="text-neutral-700">/</span> : null}
                              <button
                                type="button"
                                onClick={() => handleJumpToPart(partNum)}
                                className="text-neutral-300 hover:text-white underline underline-offset-2 cursor-pointer"
                              >
                                Part {partNum}
                              </button>
                            </span>
                          ))}
                        </nav>
                      ) : null}
                    </div>

                    <span>
                      Export PDF opens Save dialog to choose folder &amp; destination
                    </span>
                  </div>

                  <TranscriptDocument
                    session={activeSession}
                    tone={previewTone}
                    pageSize={pageSize}
                  />
                </div>
              </>
            ) : (
              <div className="relative flex-1 flex flex-col items-center justify-center p-8 text-center bg-black overflow-hidden">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-quota-pattern opacity-60"
                />
                <div className="relative z-10 max-w-md space-y-4">
                  <h2 className="font-editorial text-3xl sm:text-4xl font-normal text-white tracking-[-0.02em]">
                    Drop your sessions to preview
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed">
                    Import a <span className="font-mono text-neutral-200">.codex/sessions</span> folder or drop <span className="font-mono text-neutral-200">.jsonl</span> files to decode your chat history and preview the PDF here. Nothing leaves your computer.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="h-9 px-4 border border-white bg-white text-black text-xs font-medium hover:bg-neutral-200 transition-colors cursor-pointer"
                    >
                      Browse Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-4 border border-neutral-700 bg-black text-white text-xs hover:bg-white hover:text-black transition-colors cursor-pointer"
                    >
                      Import .jsonl
                    </button>
                    <button
                      type="button"
                      onClick={onLoadDemo}
                      className="h-9 px-4 border border-neutral-800 bg-black text-neutral-300 text-xs hover:border-neutral-500 hover:text-white transition-colors cursor-pointer"
                    >
                      Demo Chat
                    </button>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>

        {/* Collapsible Bottom Stats Strip */}
        <footer className="border-t border-neutral-800 bg-black px-3 sm:px-4 py-1.5 flex items-center justify-between gap-3 shrink-0 font-mono text-[11px] text-neutral-500">
          {statusExpanded ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 truncate">
              {workspace ? (
                <span>
                  {isDesktop && desktopSessionsDir ? `${desktopSessionsDir} · ` : ''}
                  Loaded {workspace.sessions.length} session{workspace.sessions.length === 1 ? '' : 's'}
                  {hiddenSubagentCount > 0
                    ? ` (${hiddenSubagentCount} subagent log${hiddenSubagentCount === 1 ? '' : 's'} hidden)`
                    : ''}
                  {' · '}
                  {workspace.sessionFiles} file{workspace.sessionFiles === 1 ? '' : 's'}
                  {workspace.hasIndex ? ' · indexed' : ''}
                  {desktopSkippedLocked > 0 ? ` · ${desktopSkippedLocked} locked skipped` : ''}
                  {' · '}
                  100% local
                </span>
              ) : (
                <span>
                  {isDesktop && desktopSessionsDir
                    ? `${desktopSessionsDir} · Ready`
                    : 'Ready · Drop .jsonl or sessions folder · 100% local'}
                </span>
              )}
              {notice ? <span className="text-neutral-200">· {notice}</span> : null}
            </div>
          ) : (
            <span className="truncate">
              {workspace ? `${visibleSessions.length} shown` : 'Ready'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setStatusExpanded((v) => !v)}
            aria-label={statusExpanded ? 'Collapse status strip' : 'Expand status strip'}
            className="text-neutral-500 hover:text-white transition-colors shrink-0 p-0.5 cursor-pointer"
          >
            {statusExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.6} />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.6} />
            )}
          </button>
        </footer>
      </div>

      {contextMenu ? (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entries={contextMenu.entries}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </div>
  );
}
