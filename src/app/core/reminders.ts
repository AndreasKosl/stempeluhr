import { Injectable, inject } from '@angular/core';
import { Reminder } from '../native/stempel';
import { Calc } from './calc';
import { MINUTE, dateKey, fmtDuration, fmtTime, timeToTs } from './date-utils';
import { Store } from './store';

/** feste IDs – identisch in ReminderScheduler.java */
export const REMINDER_IDS = { target: 101, break6: 102, break9: 103, forgot: 104 } as const;

/**
 * Erinnerungen für die laufende Arbeitszeit, genau berechnet aus den Einträgen
 * (inkl. eingetragener Pausen). Die native Seite plant sie als Alarme.
 */
@Injectable({ providedIn: 'root' })
export class Reminders {
  private calc = inject(Calc);
  private store = inject(Store);

  list(now: number): Reminder[] {
    const n = this.store.data().settings.notify;
    const w = this.calc.runningWork();
    if (!w) return [];
    const out: Reminder[] = [];
    const day = dateKey(Math.max(w.start, now));
    const t = this.calc.day(day, now);
    const paused = !!this.calc.runningPause();

    // Während einer Pause steht das Ende nicht fest – nach „Weiter“ wird neu berechnet
    if (n.target && !paused) {
      const at = this.calc.endEstimate(t, Math.max(now, w.start));
      if (at) out.push({ id: REMINDER_IDS.target, at, title: 'Sollzeit erreicht', text: `Heute ${fmtDuration(t.targetMin)} h gearbeitet – Feierabend!` });
    }
    if (n.breaks && !paused) {
      // Arbeitszeit läuft ab jetzt weiter; Start in der Zukunft (Verzögerung) zählt erst ab Beginn
      const from = Math.max(now, w.start);
      // auch schon eingetragene, noch bevorstehende Pausen (z. B. Mittagspause per Button) zählen
      const pauseMin = t.entries
        .filter((e) => e.kind === 'pause')
        .reduce((s, e) => s + ((e.end ?? now) - e.start) / MINUTE, 0);
      if (t.workedMin < 360 && pauseMin < 30) {
        out.push({ id: REMINDER_IDS.break6, at: from + (360 - t.workedMin) * MINUTE, title: 'Zeit für eine Pause', text: '6 Stunden gearbeitet – ab 6 h sind 30 Minuten Pause vorgeschrieben.' });
      }
      if (t.workedMin < 540 && pauseMin < 45) {
        out.push({ id: REMINDER_IDS.break9, at: from + (540 - t.workedMin) * MINUTE, title: 'Pause nachholen', text: '9 Stunden gearbeitet – ab 9 h sind 45 Minuten Pause vorgeschrieben.' });
      }
    }
    if (n.forgot) {
      const at = timeToTs(dateKey(w.start), n.forgotAt);
      if (at > now && at > w.start) {
        out.push({ id: REMINDER_IDS.forgot, at, title: 'Noch eingestempelt', text: `Die Arbeitszeit läuft seit ${fmtTime(w.start)} – vergessen auszustempeln?` });
      }
    }
    return out.filter((r) => r.at > now);
  }
}
