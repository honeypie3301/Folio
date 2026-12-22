export interface MenuPositionInput {
  x: number;
  y: number;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  margin?: number;
}

export interface MenuPosition {
  left: number;
  top: number;
}

export function clampMenuPosition({
  x,
  y,
  menuWidth,
  menuHeight,
  viewportWidth,
  viewportHeight,
  margin = 8,
}: MenuPositionInput): MenuPosition {
  let left = x;
  if (x + menuWidth + margin > viewportWidth) {
    left = x - menuWidth;
  }
  const maxLeft = Math.max(margin, viewportWidth - menuWidth - margin);
  left = Math.min(Math.max(margin, left), maxLeft);

  let top = y;
  if (y + menuHeight + margin > viewportHeight) {
    top = y - menuHeight;
  }
  const maxTop = Math.max(margin, viewportHeight - menuHeight - margin);
  top = Math.min(Math.max(margin, top), maxTop);

  return { left, top };
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below.
    }
  }
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}
