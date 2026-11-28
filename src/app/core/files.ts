import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Datei über das Android-Teilen-Menü weitergeben (z. B. in Drive speichern).
 * Die WebView kann weder `navigator.share` mit Dateien noch `<a download>` – darum über Filesystem + Share.
 * Im Browser (Entwicklung/Tests) wird die Datei heruntergeladen.
 */
export async function shareFile(content: string, filename: string, mime: string): Promise<'shared' | 'downloaded'> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try {
      await Share.share({ title: filename, files: [uri] });
    } catch (e) {
      // Abbruch im Teilen-Menü
      throw Object.assign(new Error((e as Error).message), { name: 'AbortError' });
    }
    return 'shared';
  }
  const url = URL.createObjectURL(new File([content], filename, { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
