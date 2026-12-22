import { useState, type MouseEvent } from 'react';
import { ContextMenu, type ContextMenuEntry } from './ContextMenu';

interface LandingViewProps {
  onDownload: () => void;
  onOpenWebApp: () => void;
}

export function LandingView({ onDownload, onOpenWebApp }: LandingViewProps) {
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);

  const handleContextMenu = (e: MouseEvent<HTMLElement>) => {
    e.preventDefault();
    setMenuPos({ x: e.clientX, y: e.clientY });
  };

  const menuEntries: ContextMenuEntry[] = [
    {
      id: 'open-web',
      label: 'Open Web App',
      onSelect: onOpenWebApp,
    },
    {
      id: 'download-app',
      label: 'Download Windows App',
      onSelect: onDownload,
    },
  ];

  return (
    <main
      onContextMenu={handleContextMenu}
      className="relative min-h-dvh w-full bg-black text-white flex flex-col items-center justify-center px-6 overflow-hidden select-none"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-quota-pattern"
      />

      <div className="relative z-10 flex flex-col items-center text-center max-w-4xl">
        <h1 className="animate-title-in font-editorial text-[clamp(3.75rem,11vw,8.5rem)] leading-none tracking-[-0.03em] font-normal text-white">
          Folio
        </h1>

        <div className="animate-cta-in mt-10 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full sm:w-auto">
          <button
            type="button"
            onClick={onDownload}
            className="min-h-[44px] px-7 border border-neutral-700 bg-black text-white text-sm tracking-[0.14em] uppercase transition-colors duration-150 hover:bg-white hover:text-black hover:border-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Download
          </button>
          <button
            type="button"
            onClick={onOpenWebApp}
            className="min-h-[44px] px-7 border border-neutral-700 bg-black text-white text-sm tracking-[0.14em] uppercase transition-colors duration-150 hover:bg-white hover:text-black hover:border-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Web App
          </button>
        </div>
      </div>

      <p className="animate-cta-in absolute bottom-6 inset-x-6 z-10 text-center text-neutral-500 text-xs tracking-wide">
        Export local Codex CLI chats into clean, readable PDFs.
      </p>

      {menuPos ? (
        <ContextMenu
          x={menuPos.x}
          y={menuPos.y}
          entries={menuEntries}
          onClose={() => setMenuPos(null)}
        />
      ) : null}
    </main>
  );
}
