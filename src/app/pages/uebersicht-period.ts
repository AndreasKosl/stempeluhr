import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Calc, DayInfo } from '../core/calc';
import { Clock } from '../core/clock';
import { addDays, endOfMonth, fmtDate, fmtMonthShort, isoWeek, nowMs, startOfMonth, startOfWeek } from '../core/date-utils';
import { ABSENCE_LABELS } from '../core/models';
import { Icon } from '../shared/icon';
import { DayPipe, DurPipe, HmPipe, NumPipe } from '../shared/pipes';

export type Mode = 'woche' | 'monat' | 'jahr';

interface WeekGroup {
  kw: number;
  days: DayInfo[];
  worked: number;
  diff: number;
}

/** Erster und letzter Tag des Zeitraums, in dem `anchor` liegt */
export function periodBounds(mode: Mode, anchor: string): readonly [string, string] {
  switch (mode) {
    case 'woche': {
      const s = startOfWeek(anchor);
      return [s, addDays(s, 6)];
    }
    case 'monat':
      return [startOfMonth(anchor), endOfMonth(anchor)];
    default:
      return [`${anchor.slice(0, 4)}-01-01`, `${anchor.slice(0, 4)}-12-31`];
  }
}

/** Inhalt der Übersicht für einen Zeitraum (Woche/Monat/Jahr) – wird fürs Wischen dreifach gerendert */
@Component({
  selector: 'app-uebersicht-period',
  imports: [Icon, DurPipe, HmPipe, DayPipe, NumPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './uebersicht-period.html',
  styleUrl: './uebersicht-period.scss',
})
export class UebersichtPeriod {
  protected calc = inject(Calc);
  private clock = inject(Clock);
  protected readonly absenceLabels = ABSENCE_LABELS;

  readonly mode = input.required<Mode>();
  readonly anchor = input.required<string>();
  readonly openMonth = output<string>();

  protected bounds = computed(() => periodBounds(this.mode(), this.anchor()));

  protected summary = computed(() => {
    // Nur bei laufendem Timer sekündlich neu berechnen
    const now = this.calc.runningWork() ? this.clock.now() : nowMs();
    const [a, b] = this.bounds();
    return this.calc.range(a, b, now);
  });

  /** Saldo am Ende des gewählten Zeitraums (bzw. live, wenn der Zeitraum heute einschließt) */
  protected saldo = computed(() => {
    const end = this.bounds()[1];
    const past = end < this.clock.today();
    return { value: this.calc.balanceAt(end), label: past ? `Saldo ${fmtDate(end).slice(0, 6)}` : 'Saldo' };
  });

  protected weeks = computed<WeekGroup[]>(() => {
    const groups: WeekGroup[] = [];
    for (const d of this.summary().days) {
      const kw = isoWeek(d.key);
      let g = groups[groups.length - 1];
      if (!g || g.kw !== kw) groups.push((g = { kw, days: [], worked: 0, diff: 0 }));
      g.days.push(d);
      g.worked += d.workedMin;
      if (!d.isFuture) g.diff += d.diffMin;
    }
    return groups;
  });

  protected months = computed(() => {
    const year = this.anchor().slice(0, 4);
    const out: { key: string; label: string; worked: number; target: number; diff: number; ho: number; buero: number }[] = [];
    const today = this.clock.today();
    for (let m = 1; m <= 12; m++) {
      const key = `${year}-${String(m).padStart(2, '0')}-01`;
      if (key > today) break;
      const days = this.summary().days.filter((d) => d.key.startsWith(key.slice(0, 7)));
      const start = this.calc.trackingStart();
      out.push({
        key,
        label: fmtMonthShort(key),
        worked: days.reduce((s, d) => s + d.workedMin, 0),
        target: days.reduce((s, d) => s + d.targetMin, 0),
        diff: days.filter((d) => !d.isFuture && start && d.key >= start).reduce((s, d) => s + d.diffMin, 0),
        ho: days.filter((d) => d.place === 'homeoffice').length,
        buero: days.filter((d) => d.place === 'buero').length,
      });
    }
    return out.reverse();
  });

  protected yearAbsences = computed(() => {
    const y = Number(this.anchor().slice(0, 4));
    return {
      urlaub: this.calc.absenceDays('urlaub', y),
      krank: this.calc.absenceDays('krank', y),
      sonder: this.calc.absenceDays('sonderurlaub', y),
      abbau: this.calc.absenceDays('abbau', y),
    };
  });

  isOff(d: DayInfo) {
    return d.plannedMin === 0 && d.workedMin === 0 && !d.absenceType;
  }
}
