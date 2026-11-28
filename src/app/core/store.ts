import { Injectable, effect, signal } from '@angular/core';
import { nowMs } from './date-utils';
import {
  Absence,
  AppData,
  OvertimeAdjustment,
  Settings,
  TimeEntry,
  WorkPlan,
  defaultSettings,
  emptyData,
  uid,
} from './models';

const KEY = 'stempeluhr.data.v1';

/** Zentraler Zustand. Alles liegt lokal im Browser (localStorage). */
@Injectable({ providedIn: 'root' })
export class Store {
  readonly data = signal<AppData>(this.load());

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data()));
      } catch (e) {
        console.error('Speichern fehlgeschlagen', e);
      }
    });
    // Synchronisation zwischen mehreren offenen Tabs
    window.addEventListener('storage', (ev) => {
      if (ev.key === KEY && ev.newValue) this.data.set(normalize(JSON.parse(ev.newValue)));
    });
    navigator.storage?.persist?.().catch(() => undefined);
  }

  private load(): AppData {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) {
      console.error('Laden fehlgeschlagen', e);
    }
    return emptyData();
  }

  replaceAll(data: AppData) {
    this.data.set(normalize(data));
  }

  private patch(fn: (d: AppData) => Partial<AppData>) {
    this.data.update((d) => ({ ...d, ...fn(d) }));
  }

  // --- Zeiteinträge ---
  addEntry(e: Omit<TimeEntry, 'id'>): TimeEntry {
    const entry: TimeEntry = { ...e, id: uid(), updatedAt: nowMs() };
    this.patch((d) => ({ entries: [...d.entries, entry] }));
    return entry;
  }

  updateEntry(id: string, changes: Partial<TimeEntry>) {
    this.patch((d) => ({
      entries: d.entries.map((e) => (e.id === id ? { ...e, ...changes, updatedAt: nowMs() } : e)),
    }));
  }

  deleteEntry(id: string) {
    this.patch((d) => ({ entries: d.entries.filter((e) => e.id !== id) }));
  }

  // --- Abwesenheiten ---
  saveAbsence(a: Omit<Absence, 'id' | 'updatedAt'> & { id?: string }) {
    const now = nowMs();
    this.patch((d) => {
      if (a.id && d.absences.some((x) => x.id === a.id)) {
        return { absences: d.absences.map((x) => (x.id === a.id ? { ...x, ...a, id: x.id, updatedAt: now } : x)) };
      }
      return { absences: [...d.absences, { ...a, id: uid(), updatedAt: now }] };
    });
  }

  deleteAbsence(id: string) {
    this.patch((d) => {
      const a = d.absences.find((x) => x.id === id);
      return {
        absences: d.absences.filter((x) => x.id !== id),
        pendingCalendarDeletes: a?.calendarEventId
          ? [...d.pendingCalendarDeletes, a.calendarEventId]
          : d.pendingCalendarDeletes,
      };
    });
  }

  /**
   * Ergebnis eines Kalender-Syncs: neue Event-IDs (`null` = Termin wurde entfernt) und erledigte Löschungen.
   * @param startedAt Beginn des Syncs – währenddessen geänderte Abwesenheiten bleiben offen
   */
  markAbsencesSynced(map: Map<string, string | null>, deletedIds: string[], startedAt: number) {
    if (!map.size && !deletedIds.length) return;
    this.patch((d) => {
      // während des Syncs gelöschte Abwesenheiten: frisch angelegte Termine beim nächsten Mal entfernen
      const orphans = [...map].filter(([id, ev]) => ev && !d.absences.some((a) => a.id === id)).map(([, ev]) => ev!);
      return {
        absences: d.absences.map((a) => {
          if (!map.has(a.id)) return a;
          const eventId = map.get(a.id);
          return eventId ? { ...a, calendarEventId: eventId, calendarSyncedAt: startedAt } : stripCalendar(a);
        }),
        pendingCalendarDeletes: [...d.pendingCalendarDeletes.filter((x) => !deletedIds.includes(x)), ...orphans],
      };
    });
  }

  /** Anderer Zielkalender: alte Termine dort löschen, alles im neuen Kalender neu anlegen. */
  changeCalendar(calendarId: string) {
    this.patch((d) => ({
      settings: { ...d.settings, calendarId },
      pendingCalendarDeletes: [
        ...d.pendingCalendarDeletes,
        ...d.absences.map((a) => a.calendarEventId).filter((x): x is string => !!x),
      ],
      absences: d.absences.map(stripCalendar),
    }));
  }

  // --- Arbeitspläne ---
  savePlan(p: WorkPlan) {
    this.patch((d) => ({
      plans: d.plans.some((x) => x.id === p.id) ? d.plans.map((x) => (x.id === p.id ? p : x)) : [...d.plans, p],
    }));
  }

  deletePlan(id: string) {
    this.patch((d) => ({ plans: d.plans.filter((x) => x.id !== id) }));
  }

  // --- Überstunden-Korrekturen ---
  saveAdjustment(a: OvertimeAdjustment) {
    this.patch((d) => ({
      adjustments: d.adjustments.some((x) => x.id === a.id)
        ? d.adjustments.map((x) => (x.id === a.id ? a : x))
        : [...d.adjustments, a],
    }));
  }

  deleteAdjustment(id: string) {
    this.patch((d) => ({ adjustments: d.adjustments.filter((x) => x.id !== id) }));
  }

  // --- Einstellungen ---
  updateSettings(s: Partial<Settings>) {
    this.patch((d) => ({ settings: { ...d.settings, ...s } }));
  }
}

export function stripCalendar(a: Absence): Absence {
  const { calendarEventId: _e, calendarSyncedAt: _s, ...rest } = a;
  return rest;
}

/** Felder aus der PWA-Zeit (Google Calendar API / Kalender-Link) */
type LegacyAbsence = Absence & { googleEventId?: string; googleSyncedAt?: number; calendarAddedAt?: number };
type LegacySettings = Settings & { googleClientId?: string; googleCalendarId?: string };

export function normalize(d: Partial<AppData>): AppData {
  const base = emptyData();
  const defaults = defaultSettings();
  const { googleClientId: _c, googleCalendarId: _g, ...settings } = (d.settings ?? {}) as Partial<LegacySettings>;
  return {
    ...base,
    ...d,
    version: 1,
    entries: d.entries ?? [],
    absences: (d.absences ?? []).map((a) => {
      const { googleEventId: _e, googleSyncedAt: _s, calendarAddedAt: _a, ...rest } = a as LegacyAbsence;
      return rest;
    }),
    plans: d.plans ?? [],
    adjustments: d.adjustments ?? [],
    // Gerätekalender-IDs sind Zahlen; Google-API-IDs der PWA lassen sich hier nicht löschen
    pendingCalendarDeletes: (d.pendingCalendarDeletes ?? []).filter((x) => /^\d+$/.test(x)),
    settings: {
      ...defaults,
      ...settings,
      geofence: { ...defaults.geofence, ...(settings.geofence ?? {}) },
      notify: { ...defaults.notify, ...(settings.notify ?? {}) },
    },
  };
}
