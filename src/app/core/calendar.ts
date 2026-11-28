import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { App } from '@capacitor/app';
import { DeviceCalendar, Stempel, nativeAvailable } from '../native/stempel';
import { addDays, nowMs } from './date-utils';
import { ABSENCE_LABELS, Absence } from './models';
import { Store } from './store';

export function absenceTitle(a: Absence): string {
  const base = a.type === 'feiertag' && a.note ? a.note : ABSENCE_LABELS[a.type];
  return a.halfDay ? `${base} (halber Tag)` : base;
}

function absenceDescription(a: Absence): string {
  return [a.type !== 'feiertag' ? a.note : '', 'Eingetragen mit Stempeluhr'].filter(Boolean).join('\n');
}

/** Name des Kalenders, der beim ersten Start automatisch gewählt wird */
const DEFAULT_CALENDAR = 'Arbeit';

/**
 * Hält die Abwesenheiten im gewählten Gerätekalender aktuell: anlegen, ändern, löschen.
 * Läuft automatisch nach jeder Änderung (entprellt), beim Start und wenn die App wieder in den Vordergrund kommt.
 */
@Injectable({ providedIn: 'root' })
export class CalendarSync {
  private store = inject(Store);
  readonly available = nativeAvailable();

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly lastSync = signal<number | null>(null);
  readonly permission = signal<'granted' | 'denied' | 'prompt' | 'unknown'>('unknown');
  readonly calendars = signal<DeviceCalendar[]>([]);

  private settings = computed(() => this.store.data().settings);
  readonly enabled = computed(() => this.available && !!this.settings().calendarId);

  private include = (a: Absence) => a.type !== 'feiertag' || this.settings().calendarIncludeHolidays;

  /** Abwesenheiten, die noch nicht (aktuell) im Kalender stehen */
  readonly pending = computed(() => {
    const d = this.store.data();
    return (
      d.absences.filter((a) => (this.include(a) ? !this.isSynced(a) : !!a.calendarEventId)).length +
      d.pendingCalendarDeletes.length
    );
  });

  private timer?: ReturnType<typeof setTimeout>;
  private again = false;

  constructor() {
    if (!this.available) return;
    effect(() => {
      // Abhängigkeiten: Abwesenheiten, Zielkalender, Feiertags-Schalter, offene Löschungen
      const d = this.store.data();
      if (!this.enabled() && !d.pendingCalendarDeletes.length) return;
      untracked(() => this.schedule());
    });
    // Noch nie gewählt (auch nach Backup-Import) → Kalender „Arbeit“ übernehmen, sobald die Liste da ist
    effect(() => {
      if (this.settings().calendarId !== null) return;
      const arbeit = this.calendars().find((c) => c.name.trim().toLowerCase() === DEFAULT_CALENDAR.toLowerCase());
      if (arbeit) untracked(() => this.store.updateSettings({ calendarId: arbeit.id }));
    });
    void App.addListener('resume', () => void this.init());
    void this.init();
  }

  isSynced(a: Absence) {
    // ≥ wäre zu großzügig: eine Änderung in derselben Millisekunde wie der Sync-Start bliebe liegen
    return !!a.calendarEventId && (a.calendarSyncedAt ?? 0) > a.updatedAt;
  }

  /** Berechtigung prüfen, Kalenderliste laden, beim allerersten Mal „Arbeit“ wählen. */
  async init() {
    try {
      const p = await Stempel.checkPermissions();
      this.permission.set(p.calendar === 'granted' ? 'granted' : p.calendar === 'denied' ? 'denied' : 'prompt');
      if (p.calendar !== 'granted') return;
      await this.loadCalendars();
      this.schedule(0);
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  async requestPermission() {
    const p = await Stempel.requestPermissions({ permissions: ['calendar'] });
    if (p.calendar !== 'granted') {
      this.permission.set('denied');
      return false;
    }
    await this.init();
    return true;
  }

  async loadCalendars() {
    const { calendars } = await Stempel.listCalendars();
    this.calendars.set(calendars);
  }

  private schedule(ms = 1500) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), ms);
  }

  /**
   * Gleicht alle Abwesenheiten mit dem Kalender ab. Offene Löschungen laufen auch ohne Zielkalender
   * (nach „nicht eintragen“), denn zum Löschen genügt die Event-ID.
   */
  async sync(): Promise<{ created: number; updated: number; deleted: number } | null> {
    if (!this.available || this.permission() !== 'granted') return null;
    if (this.busy()) {
      this.again = true;
      return null;
    }
    this.busy.set(true);
    const startedAt = nowMs();
    const result = { created: 0, updated: 0, deleted: 0 };
    const synced = new Map<string, string | null>();
    const deleted: string[] = [];
    try {
      const d = this.store.data();
      const calendarId = d.settings.calendarId;
      for (const a of calendarId ? d.absences : []) {
        if (!this.include(a)) {
          // z. B. Feiertage nach Ausschalten des Schalters wieder entfernen
          if (a.calendarEventId) {
            await Stempel.deleteEvent({ eventId: a.calendarEventId });
            synced.set(a.id, null);
            result.deleted++;
          }
          continue;
        }
        if (this.isSynced(a)) continue;
        const r = await Stempel.upsertAllDayEvent({
          calendarId: calendarId!,
          eventId: a.calendarEventId,
          title: absenceTitle(a),
          description: absenceDescription(a),
          start: a.start,
          end: addDays(a.end, 1),
          adopt: true,
        });
        synced.set(a.id, r.eventId);
        if (r.action === 'created') result.created++;
        else result.updated++;
      }
      for (const id of d.pendingCalendarDeletes) {
        await Stempel.deleteEvent({ eventId: id });
        deleted.push(id);
        result.deleted++;
      }
      this.error.set(null);
      this.lastSync.set(nowMs());
      return result;
    } catch (e) {
      const msg = (e as Error).message;
      this.error.set(msg);
      if ((e as { code?: string }).code === 'PERMISSION') this.permission.set('denied');
      return null;
    } finally {
      // auch bei Fehlern das bereits Erledigte festhalten
      this.store.markAbsencesSynced(synced, deleted, startedAt);
      this.busy.set(false);
      if (this.again) {
        this.again = false;
        this.schedule(0);
      }
    }
  }
}
