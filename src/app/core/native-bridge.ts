import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { NativeSnapshot, NativeStatus, Stempel, StempelPermission, StempelPermissions, nativeAvailable } from '../native/stempel';
import { CalendarSync } from './calendar';
import { Calc } from './calc';
import { Clock } from './clock';
import { addDays, nowMs } from './date-utils';
import { Reminders } from './reminders';
import { Store } from './store';
import { Tracking } from './tracking';
import { Ui } from './ui';

/**
 * Verbindung zur Android-Hülle:
 * - übernimmt Stempel-Ereignisse des Geofence (Warteschlange) beim Start, beim Zurückkehren und live
 * - schickt nach jeder Änderung einen Snapshot (Einstellungen, Büros, Soll je Tag, laufende Zeit, Erinnerungen)
 * - Zurück-Taste
 */
@Injectable({ providedIn: 'root' })
export class NativeBridge {
  private ui = inject(Ui);
  private router = inject(Router);
  private store = inject(Store);
  private calc = inject(Calc);
  private clock = inject(Clock);
  private track = inject(Tracking);
  private reminders = inject(Reminders);
  // Früh instanziieren, damit der Kalender-Sync ab App-Start läuft
  private calendar = inject(CalendarSync);

  readonly available = nativeAvailable();
  readonly status = signal<NativeStatus | null>(null);
  readonly permissions = signal<StempelPermissions | null>(null);
  /** erst nach dem ersten Abholen der Warteschlange konfigurieren – sonst überschreibt Angular den nativen Spiegel */
  private drained = signal(false);
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    if (!this.available) return;
    effect(() => {
      this.store.data();
      this.clock.today();
      if (!this.drained()) return;
      untracked(() => {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.push(), 300);
      });
    });
  }

  init() {
    if (Capacitor.isNativePlatform()) void App.addListener('backButton', () => this.back());
    if (!this.available) return;
    void Stempel.addListener('pendingEvents', () => void this.drain());
    void App.addListener('resume', () => {
      void this.drain();
      // z. B. nach „Standort: Immer zulassen“ in den Systemeinstellungen
      void this.refreshPermissions();
    });
    void this.drain();
    void this.refreshPermissions();
  }

  async refreshPermissions() {
    try {
      this.permissions.set(await Stempel.checkPermissions());
      await this.push();
    } catch {
      /* im Browser ohne Fake */
    }
  }

  /** Fragt eine Berechtigung an; true, wenn sie danach erteilt ist. */
  async request(p: StempelPermission): Promise<boolean> {
    try {
      const r = await Stempel.requestPermissions({ permissions: [p] });
      this.permissions.set(r);
      if (r[p] === 'granted') {
        if (p === 'location' || p === 'backgroundLocation') await this.push();
        return true;
      }
    } catch (e) {
      console.error(e);
    }
    return false;
  }

  granted(p: StempelPermission) {
    return this.permissions()?.[p] === 'granted';
  }

  /** Offene Geofence-Ereignisse übernehmen */
  async drain() {
    try {
      const { events } = await Stempel.takePendingEvents();
      if (events.length) {
        const msg = this.track.applyNativeEvents(events);
        if (msg) this.ui.show(msg, undefined, 6000);
      }
    } catch (e) {
      console.error('Geofence-Ereignisse konnten nicht übernommen werden', e);
    } finally {
      if (this.drained()) void this.push();
      else this.drained.set(true);
    }
  }

  snapshot(now = nowMs()): NativeSnapshot {
    const s = this.store.data().settings;
    const today = this.clock.today();
    const days: NativeSnapshot['days'] = {};
    for (let i = 0; i <= 14; i++) {
      const k = addDays(today, i);
      const d = this.calc.day(k, now);
      days[k] = { targetMin: Math.round(d.targetMin), workedMin: Math.round(d.workedMin), pauseMin: Math.round(d.pauseMin) };
    }
    const w = this.calc.runningWork();
    return {
      geofence: s.geofence,
      offices: s.offices,
      notify: s.notify,
      days,
      running: w ? { start: w.start, place: w.place ?? s.defaultPlace, eventId: w.startEventId } : null,
      reminders: this.reminders.list(now),
    };
  }

  async push() {
    if (!this.drained()) return;
    try {
      this.status.set(await Stempel.configure(this.snapshot()));
    } catch (e) {
      console.error('Konfiguration der Android-Hülle fehlgeschlagen', e);
    }
  }

  async refreshStatus() {
    if (!this.available) return;
    try {
      this.status.set(await Stempel.getStatus());
    } catch {
      /* im Browser ohne Fake */
    }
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
