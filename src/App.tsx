import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  parseCodexFiles,
  type ParsedWorkspace,
  type RawSessionFile,
  sanitizeFilename,
} from './codexParser';
import { isDesktopApp, loadDesktopWorkspace } from './desktopBridge';
import { generateWindowsLauncherBat, saveTextFileWithPicker } from './windowsLauncher';
import { LandingView } from './components/LandingView';
import { TranscriptDocument } from './components/TranscriptDocument';
import { WorkspaceView } from './components/WorkspaceView';

type AppView = 'landing' | 'app';

function getInitialView(desktop: boolean): AppView {
  if (desktop) {
    return 'app';
  }
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || window.location.hash === '#app') {
      return 'app';
    }
  } catch {
    return 'landing';
  }
  return 'landing';
}

export default function App() {
  const desktop = isDesktopApp();
  const [view, setView] = useState<AppView>(() => getInitialView(desktop));
  const [workspace, setWorkspace] = useState<ParsedWorkspace | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [hideSubagents, setHideSubagents] = useState(true);
  const [previewTone, setPreviewTone] = useState<'paper' | 'dark'>('paper');
  const [pageSize, setPageSize] = useState<'letter' | 'a4'>('letter');
  const [exportFilename, setExportFilename] = useState('codex-transcript');
  const [isRefreshingDesktop, setIsRefreshingDesktop] = useState(false);
  const [desktopError, setDesktopError] = useState<string | null>(null);
  const [desktopSkippedLocked, setDesktopSkippedLocked] = useState(0);
  const [desktopSessionsDir, setDesktopSessionsDir] = useState('');
  const [isPrinting, setIsPrinting] = useState(false);

  const imageObjectUrlsRef = useRef<string[]>([]);

  const revokePreviousImages = useCallback(() => {
    for (const url of imageObjectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    imageObjectUrlsRef.current = [];
  }, []);

  useEffect(() => {
    const preventNativeContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    document.addEventListener('contextmenu', preventNativeContextMenu);
    return () => {
      document.removeEventListener('contextmenu', preventNativeContextMenu);
      revokePreviousImages();
    };
  }, [revokePreviousImages]);

  const handleRefreshDesktop = useCallback(async () => {
    if (!desktop) return;
    setIsRefreshingDesktop(true);
    setDesktopError(null);
    try {
      const result = await loadDesktopWorkspace();
      revokePreviousImages();
      setDesktopSkippedLocked(result.skippedLocked);
      setDesktopSessionsDir(result.sessionsDir);
      if (result.missingDir && result.workspace.sessions.length === 0) {
        setWorkspace(null);
        setActiveSessionId(null);
        setDesktopError(`No Codex sessions folder found at ${result.sessionsDir}`);
        return;
      }
      setWorkspace(result.workspace);
      setActiveSessionId((prev) => {
        if (prev && result.workspace.sessions.some((s) => s.id === prev)) {
          return prev;
        }
        const firstRegular =
          result.workspace.sessions.find((s) => !hideSubagents || !s.isSubagent) ??
          result.workspace.sessions[0] ??
          null;
        return firstRegular?.id ?? null;
      });
    } catch {
      setDesktopError('Could not read local Codex sessions from disk.');
    } finally {
      setIsRefreshingDesktop(false);
    }
  }, [desktop, hideSubagents, revokePreviousImages]);

  useEffect(() => {
    if (desktop) {
      void handleRefreshDesktop();
    }
  }, [desktop, handleRefreshDesktop]);

  const activeSession = useMemo(() => {
    if (!workspace) return null;
    if (activeSessionId) {
      const exact = workspace.sessions.find((s) => s.id === activeSessionId);
      if (exact && (!hideSubagents || !exact.isSubagent)) return exact;
    }
    return workspace.sessions.find((s) => !hideSubagents || !s.isSubagent) ?? null;
  }, [workspace, activeSessionId, hideSubagents]);

  useEffect(() => {
    if (activeSession) {
      setExportFilename(sanitizeFilename(activeSession.title));
    }
  }, [activeSession?.id, activeSession?.title]);

  const handleLoadDemo = useCallback(async () => {
    const { buildDemoCodexFiles } = await import('./demoData');
    revokePreviousImages();
    setDesktopError(null);
    const demoFiles = buildDemoCodexFiles();
    const parsed = parseCodexFiles(demoFiles, undefined, 'Demo sessions');
    setWorkspace(parsed);
    const firstRegular = parsed.sessions.find((s) => !s.isSubagent) ?? parsed.sessions[0] ?? null;
    setActiveSessionId(firstRegular?.id ?? null);
  }, [revokePreviousImages]);

  const handleImportFiles = useCallback(
    (files: RawSessionFile[], imageUrls: Map<string, string>, label: string) => {
      revokePreviousImages();
      setDesktopError(null);
      imageObjectUrlsRef.current = Array.from(new Set(imageUrls.values()));
      const parsed = parseCodexFiles(files, imageUrls, label);
      setWorkspace(parsed);
      const firstRegular =
        parsed.sessions.find((s) => !hideSubagents || !s.isSubagent) ?? parsed.sessions[0] ?? null;
      setActiveSessionId(firstRegular?.id ?? null);
    },
    [hideSubagents, revokePreviousImages],
  );

  const handleDownloadApp = useCallback(() => {
    const bat = generateWindowsLauncherBat();
    void saveTextFileWithPicker(
      'codex_pdf.bat',
      bat,
      'text/plain',
      'Windows Batch Script',
      '.bat',
    );
  }, []);

  useEffect(() => {
    const onBeforePrint = () => {
      flushSync(() => setIsPrinting(true));
    };
    const onAfterPrint = () => {
      setIsPrinting(false);
    };
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  const handleExportPdf = useCallback(() => {
    if (!activeSession) return;
    const previousTitle = document.title;
    const safeName = sanitizeFilename(exportFilename || activeSession.title);
    document.title = safeName;

    const restore = () => {
      document.title = previousTitle;
      setIsPrinting(false);
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);

    // Ensure dynamic @page size matches user choice before printing.
    let styleEl = document.getElementById('dynamic-page-size-style') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'dynamic-page-size-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: ${pageSize}; margin: 14mm 14mm 16mm 14mm; } }`;

    flushSync(() => setIsPrinting(true));
    window.setTimeout(() => {
      window.print();
      window.setTimeout(restore, 1500);
    }, 40);
  }, [activeSession, exportFilename, pageSize]);

  return (
    <>
      {view === 'landing' && !desktop ? (
        <div className="no-print">
          <LandingView
            onDownload={handleDownloadApp}
            onOpenWebApp={() => setView('app')}
          />
        </div>
      ) : (
        <WorkspaceView
          workspace={workspace}
          activeSessionId={activeSessionId}
          hideSubagents={hideSubagents}
          previewTone={previewTone}
          pageSize={pageSize}
          exportFilename={exportFilename}
          isDesktop={desktop}
          isRefreshingDesktop={isRefreshingDesktop}
          desktopError={desktopError}
          desktopSkippedLocked={desktopSkippedLocked}
          desktopSessionsDir={desktopSessionsDir}
          onSelectSession={setActiveSessionId}
          onToggleHideSubagents={() => setHideSubagents((prev) => !prev)}
          onChangePreviewTone={setPreviewTone}
          onChangePageSize={setPageSize}
          onChangeExportFilename={setExportFilename}
          onLoadDemo={() => {
            void handleLoadDemo();
          }}
          onImportFiles={handleImportFiles}
          onRefreshDesktop={() => {
            void handleRefreshDesktop();
          }}
          onDownloadApp={handleDownloadApp}
          onBackToLanding={() => setView('landing')}
          onExportPdf={handleExportPdf}
        />
      )}

      {isPrinting && activeSession ? (
        <div className="print-only-sheet" aria-hidden="true">
          <TranscriptDocument
            session={activeSession}
            tone="paper"
            pageSize={pageSize}
            isPrintTarget
          />
        </div>
      ) : null}
    </>
  );
}
