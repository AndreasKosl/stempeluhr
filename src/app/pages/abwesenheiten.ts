import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { Calc } from '../core/calc';
import { Clock } from '../core/clock';
import { CalendarSync } from '../core/calendar';
import { fmtRange } from '../core/date-utils';
import { ABSENCE_ICONS, ABSENCE_LABELS, Absence } from '../core/models';
import { Store } from '../core/store';
import { Ui } from '../core/ui';
import { AbsenceEditor } from '../shared/absence-editor';
import { Icon } from '../shared/icon';
import { NumPipe } from '../shared/pipes';

interface Row {
  id: string;
  absence?: Absence;
  type: Absence['type'];
  title: string;
  range: string;
  days: number;
  note?: string;
  start: string;
  past: boolean;
  synced: boolean;
}

@Component({
  selector: 'app-abwesenheiten',
  imports: [Icon, NumPipe, AbsenceEditor, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './abwesenheiten.html',
  styles: `
    .vac .big {
      font-size: 40px;
      line-height: 1;
      font-weight: 400;
    }
    .vac .progress {
      margin: 12px 0 8px;
      background: rgb(255 255 255 / 0.45);
    }
    .vac .progress .planned {
      background: var(--tertiary);
      opacity: 0.45;
    }
    .vac .progress > .bar2 {
      display: flex;
      height: 100%;
      background: none;
    }
    .cal-state {
      display: inline-flex;
      color: var(--on-surface-variant);
      opacity: 0.6;
      padding: 0 4px;
    }
    .cal-state.synced {
      color: var(--positive);
      opacity: 1;
    }
  `,
})
export class AbwesenheitenPage {
  protected calc = inject(Calc);
  private clock = inject(Clock);
  private store = inject(Store);
  private ui = inject(Ui);
  private router = inject(Router);
  protected cal = inject(CalendarSync);

  protected readonly labels = ABSENCE_LABELS;
  protected readonly icons = ABSENCE_ICONS;

  protected settings = computed(() => this.store.data().settings);
  protected year = signal(Number(this.clock.today().slice(0, 4)));
  protected showHolidays = signal(false);
  protected editing = signal<Absence | null | undefined>(undefined);
  protected vac = computed(() => this.calc.vacation(this.year()));
  protected other = computed(() => ({
    krank: this.calc.absenceDays('krank', this.year()),
    sonder: this.calc.absenceDays('sonderurlaub', this.year()),
    abbau: this.calc.absenceDays('abbau', this.year()),
  }));

  protected rows = computed<Row[]>(() => {
    const y = String(this.year());
    const today = this.clock.today();
    const rows: Row[] = this.store
      .data()
      .absences.filter((a) => a.start.startsWith(y) || a.end.startsWith(y))
      .filter((a) => a.type !== 'feiertag' || this.showHolidays())
      .map((a) => ({
        id: a.id,
        absence: a,
        type: a.type,
        title: (a.type === 'feiertag' && a.note ? a.note : ABSENCE_LABELS[a.type]) + (a.halfDay ? ' (½ Tag)' : ''),
        range: fmtRange(a.start, a.end),
        days: this.calc.absenceWorkdays(a, this.year()),
        note: a.type === 'feiertag' ? undefined : a.note,
        start: a.start,
        past: a.end < today,
        synced: this.cal.isSynced(a),
      }));
    if (this.showHolidays()) {
      for (const h of this.calc.legalHolidays()) {
        if (!h.key.startsWith(y)) continue;
        rows.push({
          id: 'h' + h.key,
          type: 'feiertag',
          title: h.name,
          range: fmtRange(h.key, h.key),
          days: this.calc.plannedMin(h.key) > 0 ? 1 : 0,
          start: h.key,
          past: h.key < today,
          synced: false,
        });
      }
    }
    return rows.sort((a, b) => a.start.localeCompare(b.start));
  });

  protected upcoming = computed(() => this.rows().filter((r) => !r.past));
  protected past = computed(() => this.rows().filter((r) => r.past).reverse());

  iconOf(t: Absence["type"]) {
    return ABSENCE_ICONS[t];
  }

  vacPct(v: number) {
    const e = this.vac().entitlement;
    return e > 0 ? Math.min(100, (v / e) * 100) : 0;
  }

  /** Kopfzeilen-Symbol: jetzt synchronisieren bzw. Kalender einrichten */
  async syncNow() {
    if (!this.cal.available) {
      this.ui.show('Kalender-Sync gibt es nur in der Android-App');
      return;
    }
    if (!this.cal.enabled() || this.cal.permission() !== 'granted') {
      void this.router.navigateByUrl('/einstellungen');
      this.ui.show('Bitte zuerst einen Kalender wählen');
      return;
    }
    const r = await this.cal.sync();
    if (r) this.ui.show(`Kalender aktuell: ${r.created} neu, ${r.updated} aktualisiert, ${r.deleted} gelöscht`, undefined, 5000);
    else if (this.cal.error()) this.ui.show(`Kalender-Sync fehlgeschlagen: ${this.cal.error()}`, undefined, 6000);
  }
}
