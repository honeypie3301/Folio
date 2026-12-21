import { Fragment, memo, type ReactNode, useMemo } from 'react';
import { type InlineToken, type MarkdownBlock, parseMarkdown } from '../markdown';

interface MarkdownContentProps {
  content: string;
  tone: 'paper' | 'dark';
}

function renderInline(tokens: InlineToken[], tone: 'paper' | 'dark', keyPrefix: string): ReactNode[] {
  const isPaper = tone === 'paper';
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case 'text':
        return <Fragment key={key}>{token.text}</Fragment>;
      case 'strong':
        return (
          <strong key={key} className={isPaper ? 'font-semibold text-neutral-950' : 'font-semibold text-white'}>
            {renderInline(token.children, tone, key)}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic">
            {renderInline(token.children, tone, key)}
          </em>
        );
      case 'strike':
        return (
          <del key={key} className="line-through opacity-75">
            {renderInline(token.children, tone, key)}
          </del>
        );
      case 'code':
        return (
          <code
            key={key}
            className={
              isPaper
                ? 'font-mono text-[0.875em] bg-neutral-100 text-neutral-900 px-1 py-0.5 [overflow-wrap:anywhere] border border-neutral-200'
                : 'font-mono text-[0.875em] bg-neutral-900 text-neutral-100 px-1 py-0.5 [overflow-wrap:anywhere] border border-neutral-800'
            }
          >
            {token.code}
          </code>
        );
      case 'link':
        return (
          <a
            key={key}
            href={token.href}
            target="_blank"
            rel="noopener noreferrer"
            className={
              isPaper
                ? 'text-blue-700 underline underline-offset-2 hover:text-blue-900 break-all'
                : 'text-neutral-200 underline underline-offset-2 hover:text-white break-all'
            }
          >
            {token.label}
          </a>
        );
      default:
        return null;
    }
  });
}

function renderBlocks(blocks: MarkdownBlock[], tone: 'paper' | 'dark', keyPrefix: string): ReactNode[] {
  const isPaper = tone === 'paper';
  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-b-${idx}`;
    switch (block.type) {
      case 'heading': {
        const headingClass =
          block.level <= 2
            ? isPaper
              ? 'text-[15px] font-semibold text-neutral-950 mt-4 mb-1.5 leading-snug'
              : 'text-[15px] font-semibold text-white mt-4 mb-1.5 leading-snug'
            : block.level === 3
              ? isPaper
                ? 'text-[13.5px] font-semibold text-neutral-950 mt-3.5 mb-1.5 leading-snug'
                : 'text-[13.5px] font-semibold text-white mt-3.5 mb-1.5 leading-snug'
              : isPaper
                ? 'text-[12.5px] font-semibold text-neutral-900 mt-3 mb-1 leading-snug'
                : 'text-[12.5px] font-semibold text-neutral-100 mt-3 mb-1 leading-snug';
        if (block.level === 1) {
          return <h1 key={key} className={headingClass}>{renderInline(block.tokens, tone, key)}</h1>;
        }
        if (block.level === 2) {
          return <h2 key={key} className={headingClass}>{renderInline(block.tokens, tone, key)}</h2>;
        }
        if (block.level === 3) {
          return <h3 key={key} className={headingClass}>{renderInline(block.tokens, tone, key)}</h3>;
        }
        return <h4 key={key} className={headingClass}>{renderInline(block.tokens, tone, key)}</h4>;
      }

      case 'paragraph':
        return (
          <p
            key={key}
            className={
              isPaper
                ? 'text-[13px] leading-[1.6] text-neutral-900 my-2 whitespace-pre-wrap break-words'
                : 'text-[13px] leading-[1.65] text-neutral-200 my-2 whitespace-pre-wrap break-words'
            }
          >
            {renderInline(block.tokens, tone, key)}
          </p>
        );

      case 'code':
        return (
          <div
            key={key}
            className={
              isPaper
                ? 'print-code-block my-2.5 border border-neutral-300 bg-neutral-50'
                : 'print-code-block my-2.5 border border-neutral-800 bg-neutral-950'
            }
          >
            {block.lang ? (
              <div
                className={
                  isPaper
                    ? 'font-mono text-[10px] uppercase tracking-[0.08em] text-neutral-500 border-b border-neutral-200 bg-neutral-100 px-2.5 py-1'
                    : 'font-mono text-[10px] uppercase tracking-[0.08em] text-neutral-500 border-b border-neutral-800 bg-black px-2.5 py-1'
                }
              >
                {block.lang}
              </div>
            ) : null}
            <pre
              className={
                isPaper
                  ? 'font-mono text-[11.5px] leading-[1.55] text-neutral-900 p-2.5 overflow-x-auto whitespace-pre-wrap break-words'
                  : 'font-mono text-[11.5px] leading-[1.55] text-neutral-200 p-2.5 overflow-x-auto whitespace-pre-wrap break-words'
              }
            >
              <code>{block.code}</code>
            </pre>
          </div>
        );

      case 'blockquote':
        return (
          <blockquote
            key={key}
            className={
              isPaper
                ? 'print-blockquote my-2.5 border border-neutral-200 bg-neutral-50 px-3 py-2 text-neutral-700'
                : 'print-blockquote my-2.5 border border-neutral-800 bg-neutral-950 px-3 py-2 text-neutral-300'
            }
          >
            {renderBlocks(block.blocks, tone, key)}
          </blockquote>
        );

      case 'list': {
        const listClass = isPaper
          ? `my-2 pl-5 space-y-1 text-[13px] leading-[1.55] text-neutral-900 ${block.ordered ? 'list-decimal' : 'list-disc'}`
          : `my-2 pl-5 space-y-1 text-[13px] leading-[1.6] text-neutral-200 ${block.ordered ? 'list-decimal' : 'list-disc'}`;
        if (block.ordered) {
          return (
            <ol key={key} start={block.start} className={listClass}>
              {block.items.map((item, itemIdx) => (
                <li key={`${key}-li-${itemIdx}`} className="break-words">
                  {renderInline(item, tone, `${key}-li-${itemIdx}`)}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <ul key={key} className={listClass}>
            {block.items.map((item, itemIdx) => (
              <li key={`${key}-li-${itemIdx}`} className="break-words">
                {renderInline(item, tone, `${key}-li-${itemIdx}`)}
              </li>
            ))}
          </ul>
        );
      }

      case 'table':
        return (
          <div key={key} className="print-table-wrap my-2.5 overflow-x-auto max-w-full min-w-0">
            <table
              className={
                isPaper
                  ? 'w-full border-collapse text-[12px] text-neutral-900 border border-neutral-300'
                  : 'w-full border-collapse text-[12px] text-neutral-200 border border-neutral-800'
              }
            >
              <thead>
                <tr className={isPaper ? 'bg-neutral-100' : 'bg-neutral-950'}>
                  {block.headers.map((header, hIdx) => (
                    <th
                      key={`${key}-th-${hIdx}`}
                      className={
                        isPaper
                          ? 'border border-neutral-300 px-2.5 py-1.5 text-left font-semibold text-neutral-900 align-top'
                          : 'border border-neutral-800 px-2.5 py-1.5 text-left font-semibold text-white align-top'
                      }
                    >
                      {renderInline(header, tone, `${key}-th-${hIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rIdx) => (
                  <tr
                    key={`${key}-tr-${rIdx}`}
                    className={isPaper ? (rIdx % 2 === 1 ? 'bg-neutral-50/70' : 'bg-white') : 'bg-black'}
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={`${key}-td-${rIdx}-${cIdx}`}
                        className={
                          isPaper
                            ? 'border border-neutral-300 px-2.5 py-1.5 align-top break-words'
                            : 'border border-neutral-800 px-2.5 py-1.5 align-top break-words'
                        }
                      >
                        {renderInline(cell, tone, `${key}-td-${rIdx}-${cIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'hr':
        return (
          <hr
            key={key}
            className={isPaper ? 'my-3 border-t border-neutral-300' : 'my-3 border-t border-neutral-800'}
          />
        );

      default:
        return null;
    }
  });
}

export const MarkdownContent = memo(function MarkdownContent({ content, tone }: MarkdownContentProps) {
  const blocks = useMemo(() => parseMarkdown(content), [content]);
  return <div className="min-w-0 [overflow-wrap:anywhere]">{renderBlocks(blocks, tone, 'md')}</div>;
});
