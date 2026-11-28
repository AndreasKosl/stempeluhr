import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CalendarSync } from './calendar';
import { Ui } from './ui';

/** Verbindung zur Android-Hülle: Zurück-Taste, später Geofence-Ereignisse und Erinnerungen. */
@Injectable({ providedIn: 'root' })
export class NativeBridge {
  private ui = inject(Ui);
  private router = inject(Router);
  // Früh instanziieren, damit der Kalender-Sync ab App-Start läuft
  private calendar = inject(CalendarSync);
  readonly native = Capacitor.isNativePlatform();

  init() {
    if (!this.native) return;
    void App.addListener('backButton', () => this.back());
  }

  /** Zurück: offenes Sheet schließen → Dialog abbrechen → zur vorherigen Seite → App minimieren */
  private back() {
    const scrim = document.querySelector<HTMLElement>('app-sheet .scrim');
    if (scrim) {
      scrim.click();
      return;
    }
    if (this.ui.confirmReq()) {
      this.ui.answer(false);
      return;
    }
    if (!this.router.url.startsWith('/heute')) {
      if (history.length > 1) history.back();
      else void this.router.navigateByUrl('/heute', { replaceUrl: true });
      return;
    }
    void App.minimizeApp();
  }
}
