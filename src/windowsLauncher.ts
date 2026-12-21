import syncedBatContent from './generated/codex_pdf.bat?raw';

export function generateWindowsLauncherBat(): string {
  return syncedBatContent;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
}

interface SaveFileHandle {
  createWritable: () => Promise<{
    write: (data: string | Blob) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

export async function saveBlobWithPicker(
  filename: string,
  blob: Blob,
  mimeType: string,
  description: string,
  extension: string,
): Promise<'saved' | 'cancelled'> {
  const win = window as unknown as {
    showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<SaveFileHandle>;
  };

  if (typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description,
            accept: { [mimeType]: [extension] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'saved';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'saved';
}

export async function saveTextFileWithPicker(
  filename: string,
  content: string,
  mimeType: string,
  description: string,
  extension: string,
): Promise<'saved' | 'cancelled'> {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  return saveBlobWithPicker(filename, blob, mimeType, description, extension);
}
