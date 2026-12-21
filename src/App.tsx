import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  parseCodexFiles,
  type ParsedWorkspace,
  type RawSessionFile,
  sanitizeFilename,
} from './codexParser';
import { buildDemoCodexFiles } from './demoData';
import { generateWindowsLauncherBat, saveTextFileWithPicker } from './windowsLauncher';
import { LandingView } from './components/LandingView';
import { TranscriptDocument } from './components/TranscriptDocument';
import { WorkspaceView } from './components/WorkspaceView';

type AppView = 'landing' | 'app';

function getInitialView(): AppView {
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
  const [view, setView] = useState<AppView>(getInitialView);
  const [workspace, setWorkspace] = useState<ParsedWorkspace | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [hideSubagents, setHideSubagents] = useState(true);
  const [previewTone, setPreviewTone] = useState<'paper' | 'dark'>('paper');
  const [pageSize, setPageSize] = useState<'letter' | 'a4'>('letter');
  const [exportFilename, setExportFilename] = useState('codex-transcript');

  const imageObjectUrlsRef = useRef<string[]>([]);

  const revokePreviousImages = useCallback(() => {
    for (const url of imageObjectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    imageObjectUrlsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      revokePreviousImages();
    };
  }, [revokePreviousImages]);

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

  const handleLoadDemo = useCallback(() => {
    revokePreviousImages();
    const demoFiles = buildDemoCodexFiles();
    const parsed = parseCodexFiles(demoFiles, undefined, 'Demo sessions');
    setWorkspace(parsed);
    const firstRegular = parsed.sessions.find((s) => !s.isSubagent) ?? parsed.sessions[0] ?? null;
    setActiveSessionId(firstRegular?.id ?? null);
  }, [revokePreviousImages]);

  const handleImportFiles = useCallback(
    (files: RawSessionFile[], imageUrls: Map<string, string>, label: string) => {
      revokePreviousImages();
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

  const handleExportPdf = useCallback(() => {
    if (!activeSession) return;
    const previousTitle = document.title;
    const safeName = sanitizeFilename(exportFilename || activeSession.title);
    document.title = safeName;

    const restore = () => {
      document.title = previousTitle;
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

    window.setTimeout(() => {
      window.print();
      window.setTimeout(restore, 1500);
    }, 40);
  }, [activeSession, exportFilename, pageSize]);

  return (
    <>
      {view === 'landing' ? (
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
          onSelectSession={setActiveSessionId}
          onToggleHideSubagents={() => setHideSubagents((prev) => !prev)}
          onChangePreviewTone={setPreviewTone}
          onChangePageSize={setPageSize}
          onChangeExportFilename={setExportFilename}
          onLoadDemo={handleLoadDemo}
          onImportFiles={handleImportFiles}
          onDownloadApp={handleDownloadApp}
          onBackToLanding={() => setView('landing')}
          onExportPdf={handleExportPdf}
        />
      )}

      {activeSession ? (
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
