import { Injectable, computed, inject, signal } from '@angular/core';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Ui } from './ui';

/** Wird im Release-Build per `ng build --define BUILD_VERSION=...` auf den Git-Tag gesetzt (z. B. "v1.2.0"). */
declare const BUILD_VERSION: string;

const RAW_VERSION: string = typeof BUILD_VERSION === 'string' ? BUILD_VERSION : 'dev';
/** Version des laufenden Builds ohne führendes "v"; lokal "dev", CI-Debug-Builds "dev <Datum> · <Hash>". */
export const APP_VERSION = RAW_VERSION.replace(/^v/, '');
/** Nur echte Releases (Versionsnummer) vergleichen sich mit GitHub */
const IS_RELEASE = /^\d/.test(APP_VERSION);

const RELEASES_API = 'https://api.github.com/repos/AndreasKosl/stempeluhr/releases/latest';

interface Release {
  tag_name: string;
  html_url: string;
  assets: { name: string; browser_download_url: string }[];
}

/** Vergleicht "1.10.0" mit "1.9.2" numerisch; >0, wenn a neuer ist. */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Sucht auf GitHub Releases nach einer neueren APK. Installiert wird per Hand. */
@Injectable({ providedIn: 'root' })
export class Updates {
  private ui = inject(Ui);

  readonly latest = signal<{ version: string; url: string } | null>(null);
  readonly checking = signal(false);
  /** Neuere Version als die installierte verfügbar */
  readonly ready = computed(() => {
    const l = this.latest();
    return !!l && IS_RELEASE && compareVersions(l.version, APP_VERSION) > 0;
  });

  constructor() {
    // Beim Start still nachsehen – nur in der installierten App mit echter Versionsnummer
    if (Capacitor.isNativePlatform() && IS_RELEASE) {
      setTimeout(() => void this.check(true), 3000);
    }
  }

  async check(silent = false) {
    this.checking.set(true);
    try {
      const r = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error(`GitHub ${r.status}`);
      const rel = (await r.json()) as Release;
      const apk = rel.assets.find((a) => a.name.endsWith('.apk'));
      this.latest.set({ version: rel.tag_name.replace(/^v/, ''), url: apk?.browser_download_url ?? rel.html_url });
      if (this.ready()) {
        this.ui.show(`Version ${this.latest()!.version} verfügbar`, { label: 'Herunterladen', run: () => this.download() }, 15000);
      } else if (!silent) {
        this.ui.show(!IS_RELEASE ? `Neueste Version: ${this.latest()!.version}` : 'Stempeluhr ist auf dem neuesten Stand');
      }
    } catch {
      if (!silent) this.ui.show('Update-Suche fehlgeschlagen – bist du online?');
    } finally {
      this.checking.set(false);
    }
  }

  /** Öffnet die APK im Browser; Android fragt danach nach der Installation. */
  async download() {
    const l = this.latest();
    if (l) await Browser.open({ url: l.url });
  }
}
