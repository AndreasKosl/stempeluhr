import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Calc } from '../core/calc';
import { Clock } from '../core/clock';
import { addDays, addMonths, fmtDate, fmtMonth, isoWeek } from '../core/date-utils';
import { Icon } from '../shared/icon';
import { Swipe } from '../shared/swipe';
import { Mode, UebersichtPeriod, periodBounds } from './uebersicht-period';

const MODE_KEY = 'stempeluhr.uebersicht.mode';

/** Anker um `dir` Zeiträume verschieben */
function shift(mode: Mode, a: string, dir: number) {
  switch (mode) {
    case 'woche':
      return addDays(a, 7 * dir);
    case 'monat':
      return addMonths(a, dir);
    default:
      return `${Number(a.slice(0, 4)) + dir}-01-01`;
  }
}

@Component({
  selector: 'app-uebersicht',
  imports: [Icon, Swipe, UebersichtPeriod],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './uebersicht.html',
  styleUrl: './uebersicht.scss',
})
export class UebersichtPage {
  protected calc = inject(Calc);
  private clock = inject(Clock);

  protected mode = signal<Mode>((sessionStorage.getItem(MODE_KEY) as Mode) || 'woche');
  protected anchor = signal(this.clock.today());
  protected prevAnchor = computed(() => shift(this.mode(), this.anchor(), -1));
  protected nextAnchor = computed(() => shift(this.mode(), this.anchor(), 1));

  protected title = computed(() => {
    const [a, b] = periodBounds(this.mode(), this.anchor());
    switch (this.mode()) {
      case 'woche':
        return `KW ${isoWeek(a)} · ${fmtDate(a).slice(0, 6)} – ${fmtDate(b).slice(0, 6)}`;
      case 'monat':
        return fmtMonth(a);
      default:
        return a.slice(0, 4);
    }
  });

  setMode(m: Mode) {
    this.mode.set(m);
    sessionStorage.setItem(MODE_KEY, m);
  }

  move(dir: number) {
    this.anchor.set(shift(this.mode(), this.anchor(), dir));
  }

  openMonth(key: string) {
    this.anchor.set(key);
    this.setMode('monat');
  }
}
