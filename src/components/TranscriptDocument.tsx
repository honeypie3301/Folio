import { memo } from 'react';
import {
  type CodexSession,
  formatTimestampWithOffset,
} from '../codexParser';
import { MarkdownContent } from './MarkdownContent';

interface TranscriptDocumentProps {
  session: CodexSession;
  tone: 'paper' | 'dark';
  pageSize?: 'letter' | 'a4';
  includeMetadata?: boolean;
  isPrintTarget?: boolean;
}

export const TranscriptDocument = memo(function TranscriptDocument({
  session,
  tone,
  pageSize = 'letter',
  includeMetadata = true,
  isPrintTarget = false,
}: TranscriptDocumentProps) {
  const isPaper = tone === 'paper';
  const hasMultipleParts = session.sourceFiles.length > 1;
  const startText = formatTimestampWithOffset(session.firstTimestampMs || session.firstTimestamp);
  const endText = formatTimestampWithOffset(session.lastTimestampMs || session.lastTimestamp);
  const timeRange =
    startText !== '—' && endText !== '—' && startText !== endText
      ? `${startText} — ${endText}`
      : startText !== '—'
        ? startText
        : endText;

  const sheetWidthClass = isPrintTarget
    ? 'w-full'
    : pageSize === 'a4'
      ? 'max-w-[794px]'
      : 'max-w-[816px]';

  return (
    <article
      className={
        isPaper
          ? `${sheetWidthClass} mx-auto bg-white text-neutral-950 ${isPrintTarget ? 'p-0' : 'p-6 sm:p-10 border border-neutral-300 shadow-[0_0_0_1px_rgba(255,255,255,0.08)]'}`
          : 'w-full max-w-[880px] mx-auto bg-black text-white px-4 py-6 sm:px-6'
      }
    >
      {/* Document Header */}
      <header
        className={
          isPaper
            ? 'pb-4 mb-5 border-b border-neutral-300'
            : 'pb-4 mb-5 border-b border-neutral-800'
        }
      >
        <h1
          className={
            isPaper
              ? 'text-[22px] sm:text-[24px] font-semibold tracking-[-0.015em] text-neutral-950 leading-tight [text-wrap:balance]'
              : 'text-[20px] sm:text-[22px] font-semibold tracking-[-0.015em] text-white leading-tight [text-wrap:balance]'
          }
        >
          {session.title}
        </h1>
        {includeMetadata ? (
          <div
            className={
              isPaper
                ? 'mt-2.5 flex flex-col gap-1 text-[11px] leading-[1.45] text-neutral-600'
                : 'mt-2.5 flex flex-col gap-1 text-[11px] leading-[1.45] text-neutral-400'
            }
          >
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span>
                <span className={isPaper ? 'font-semibold text-neutral-800' : 'font-semibold text-neutral-300'}>
                  Session:
                </span>{' '}
                <span className="font-mono break-all">{session.id}</span>
              </span>
              {session.cwd ? (
                <span>
                  <span className={isPaper ? 'font-semibold text-neutral-800' : 'font-semibold text-neutral-300'}>
                    Workspace:
                  </span>{' '}
                  <span className="font-mono break-all">{session.cwd}</span>
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="tabular-nums">
                <span className={isPaper ? 'font-semibold text-neutral-800' : 'font-semibold text-neutral-300'}>
                  Messages:
                </span>{' '}
                <span className="font-mono">{session.messageCount}</span>
              </span>
              <span>
                <span className={isPaper ? 'font-semibold text-neutral-800' : 'font-semibold text-neutral-300'}>
                  Time:
                </span>{' '}
                <span className="font-mono">{timeRange}</span>
              </span>
              {session.cliVersion ? (
                <span>
                  <span className={isPaper ? 'font-semibold text-neutral-800' : 'font-semibold text-neutral-300'}>
                    Codex CLI:
                  </span>{' '}
                  <span className="font-mono">{session.cliVersion}</span>
                </span>
              ) : null}
              {session.isSubagent ? (
                <span className={isPaper ? 'font-mono text-amber-800' : 'font-mono text-neutral-300'}>
                  {session.sourceLabel}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </header>

      {/* Chronological Message Cards */}
      <div className="space-y-3.5">
        {session.messages.map((msg, index) => {
          const prevMsg = index > 0 ? session.messages[index - 1] : null;
          const showPartDivider =
            hasMultipleParts && (!prevMsg || prevMsg.partNumber !== msg.partNumber);
          const isUser = msg.role === 'user';
          const tsLabel = formatTimestampWithOffset(msg.timestampMs || msg.timestamp);
          const allowBreak = msg.text.length > 750 || msg.images.length > 0;

          const cardClass = isPaper
            ? `cv-card print-message-card ${allowBreak ? 'print-allow-break' : ''} border border-neutral-300 bg-white`
            : `cv-card print-message-card ${allowBreak ? 'print-allow-break' : ''} border border-neutral-800 bg-black`;

          const headerClass = isPaper
            ? isUser
              ? 'flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-blue-200 bg-blue-50/80'
              : 'flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-emerald-200 bg-emerald-50/80'
            : 'flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-neutral-800 bg-neutral-950';

          const speakerClass = isPaper
            ? isUser
              ? 'text-[11px] font-semibold text-blue-700 tabular-nums'
              : 'text-[11px] font-semibold text-emerald-700 tabular-nums'
            : isUser
              ? 'text-[11px] font-mono font-medium uppercase tracking-[0.08em] text-white tabular-nums'
              : 'text-[11px] font-mono font-medium uppercase tracking-[0.08em] text-neutral-400 tabular-nums';

          const tsClass = isPaper
            ? 'font-mono text-[10.5px] text-neutral-600 tabular-nums'
            : 'font-mono text-[10.5px] text-neutral-500 tabular-nums';

          return (
            <div key={`${msg.id}-${index}`}>
              {showPartDivider ? (
                <div
                  id={isPrintTarget ? undefined : `transcript-part-${msg.partNumber}`}
                  className="my-4 scroll-mt-4 flex items-center gap-3 select-none"
                >
                  <div
                    className={
                      isPaper
                        ? 'h-px flex-1 border-t border-dashed border-neutral-300'
                        : 'h-px flex-1 border-t border-dashed border-neutral-800'
                    }
                  />
                  <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-neutral-500">
                    Part {msg.partNumber}
                  </span>
                  <div
                    className={
                      isPaper
                        ? 'h-px flex-1 border-t border-dashed border-neutral-300'
                        : 'h-px flex-1 border-t border-dashed border-neutral-800'
                    }
                  />
                </div>
              ) : null}

              <section className={cardClass}>
                <div className={headerClass}>
                  <span className={speakerClass}>
                    #{index + 1} · {isUser ? 'User' : 'Codex'}
                  </span>
                  {tsLabel !== '—' ? <span className={tsClass}>{tsLabel}</span> : null}
                </div>
                <div className={isPaper ? 'px-3.5 py-2.5' : 'px-4 py-3'}>
                  {msg.images.length > 0 ? (
                    <div className="mb-2.5 space-y-2">
                      {msg.images.map((img, imgIdx) =>
                        img.previewUrl ? (
                          <figure
                            key={`${img.path}-${imgIdx}`}
                            className="print-code-block"
                          >
                            <img
                              src={img.previewUrl}
                              alt={img.name}
                              loading={isPrintTarget ? 'eager' : 'lazy'}
                              decoding={isPrintTarget ? 'sync' : 'async'}
                              referrerPolicy="no-referrer"
                              className={
                                isPaper
                                  ? 'w-full h-auto max-h-[520px] object-contain border border-neutral-200 bg-neutral-50'
                                  : 'w-full h-auto max-h-[520px] object-contain border border-neutral-800 bg-neutral-950'
                              }
                            />
                            <figcaption
                              className={
                                isPaper
                                  ? 'mt-1 text-center font-mono text-[10.5px] text-neutral-500 break-all'
                                  : 'mt-1 text-center font-mono text-[10.5px] text-neutral-500 break-all'
                              }
                            >
                              {img.name}
                            </figcaption>
                          </figure>
                        ) : (
                          <div
                            key={`${img.path}-${imgIdx}`}
                            className={
                              isPaper
                                ? 'font-mono text-[11px] text-neutral-700 border border-neutral-300 bg-neutral-50 px-2.5 py-1.5 break-all'
                                : 'font-mono text-[11px] text-neutral-300 border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 break-all'
                            }
                          >
                            [Attached image: {img.name}]
                          </div>
                        ),
                      )}
                    </div>
                  ) : null}
                  {msg.text ? <MarkdownContent content={msg.text} tone={tone} /> : null}
                </div>
              </section>
            </div>
          );
        })}
      </div>
    </article>
  );
});
