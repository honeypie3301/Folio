import { type CodexSession, formatTimestampWithOffset } from './codexParser';
import { type InlineToken, type MarkdownBlock, parseMarkdown } from './markdown';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineHtml(tokens: InlineToken[]): string {
  return tokens
    .map((token) => {
      switch (token.type) {
        case 'text':
          return escapeHtml(token.text);
        case 'strong':
          return `<strong>${renderInlineHtml(token.children)}</strong>`;
        case 'em':
          return `<em>${renderInlineHtml(token.children)}</em>`;
        case 'strike':
          return `<del>${renderInlineHtml(token.children)}</del>`;
        case 'code':
          return `<code>${escapeHtml(token.code)}</code>`;
        case 'link':
          return `<a href="${escapeHtml(token.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(token.label)}</a>`;
        default:
          return '';
      }
    })
    .join('');
}

function renderBlocksHtml(blocks: MarkdownBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case 'heading': {
          const tag = `h${Math.min(Math.max(block.level, 1), 6)}`;
          return `<${tag}>${renderInlineHtml(block.tokens)}</${tag}>`;
        }
        case 'paragraph':
          return `<p>${renderInlineHtml(block.tokens)}</p>`;
        case 'code': {
          const langHeader = block.lang
            ? `<div class="code-lang">${escapeHtml(block.lang)}</div>`
            : '';
          return `<div class="code-wrap">${langHeader}<pre><code>${escapeHtml(block.code)}</code></pre></div>`;
        }
        case 'blockquote':
          return `<blockquote>${renderBlocksHtml(block.blocks)}</blockquote>`;
        case 'list': {
          const tag = block.ordered ? 'ol' : 'ul';
          const startAttr = block.ordered && block.start !== 1 ? ` start="${block.start}"` : '';
          const items = block.items.map((item) => `<li>${renderInlineHtml(item)}</li>`).join('');
          return `<${tag}${startAttr}>${items}</${tag}>`;
        }
        case 'table': {
          const thead = block.headers
            .map((cell) => `<th>${renderInlineHtml(cell)}</th>`)
            .join('');
          const tbody = block.rows
            .map(
              (row) =>
                `<tr>${row.map((cell) => `<td>${renderInlineHtml(cell)}</td>`).join('')}</tr>`,
            )
            .join('');
          return `<div class="table-wrap"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`;
        }
        case 'hr':
          return '<hr />';
        default:
          return '';
      }
    })
    .join('\n');
}

export function formatSessionHtml(
  session: CodexSession,
  cssText: string,
  pageSize: 'letter' | 'a4' = 'letter',
): string {
  const hasMultipleParts = session.sourceFiles.length > 1;
  const startText = formatTimestampWithOffset(session.firstTimestampMs || session.firstTimestamp);
  const endText = formatTimestampWithOffset(session.lastTimestampMs || session.lastTimestamp);
  const timeRange =
    startText !== '—' && endText !== '—' && startText !== endText
      ? `${startText} — ${endText}`
      : startText !== '—'
        ? startText
        : endText;

  const parts: string[] = [];
  let lastPart = 0;

  session.messages.forEach((msg, index) => {
    if (hasMultipleParts && msg.partNumber !== lastPart) {
      lastPart = msg.partNumber;
      parts.push(`<div class="part" id="part-${lastPart}"><span>Part ${lastPart}</span></div>`);
    }

    const isUser = msg.role === 'user';
    const allowBreak = msg.text.length > 750 || msg.images.length > 0 ? ' allow-break' : '';
    const headClass = isUser ? 'msg-head head-user' : 'msg-head head-codex';
    const roleClass = isUser ? 'role-user' : 'role-codex';
    const ts = formatTimestampWithOffset(msg.timestampMs || msg.timestamp);
    const imgNotes = msg.images
      .map((img) => `<div class="img-note">[Attached image: ${escapeHtml(img.name)}]</div>`)
      .join('\n');
    const bodyHtml = msg.text ? renderBlocksHtml(parseMarkdown(msg.text)) : '';

    parts.push(
      [
        `<section class="msg${allowBreak}">`,
        `<div class="${headClass}"><span class="${roleClass}">#${index + 1} &middot; ${isUser ? 'User' : 'Codex'}</span><span class="ts">${escapeHtml(ts === '—' ? '' : ts)}</span></div>`,
        `<div class="msg-body">`,
        imgNotes,
        bodyHtml,
        `</div>`,
        `</section>`,
      ].join('\n'),
    );
  });

  const cliSpan = session.cliVersion
    ? `<span><strong>Codex CLI:</strong> ${escapeHtml(session.cliVersion)}</span>`
    : '';
  const cwdSpan = session.cwd
    ? `<span><strong>Workspace:</strong> ${escapeHtml(session.cwd)}</span>`
    : '';

  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${escapeHtml(session.title)}</title>`,
    '<style>',
    `@page { size: ${pageSize}; margin: 14mm 14mm 16mm 14mm; }`,
    cssText,
    '</style>',
    '</head>',
    '<body>',
    '<article class="doc-sheet">',
    '<header class="doc-header">',
    `<h1 class="doc-title">${escapeHtml(session.title)}</h1>`,
    '<div class="meta">',
    `<div class="meta-row"><span><strong>Session:</strong> ${escapeHtml(session.id)}</span>${cwdSpan}</div>`,
    `<div class="meta-row"><span><strong>Messages:</strong> ${session.messageCount}</span><span><strong>Time:</strong> ${escapeHtml(timeRange)}</span>${cliSpan}</div>`,
    '</div>',
    '</header>',
    parts.join('\n'),
    '</article>',
    '</body>',
    '</html>',
  ].join('\n');
}
