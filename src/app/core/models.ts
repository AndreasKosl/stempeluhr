/** Art eines Zeiteintrags. `uni` wird komplett getrennt von der Arbeitszeit behandelt. */
export type EntryKind = 'work' | 'pause' | 'uni';
export type Place = 'buero' | 'homeoffice';

export interface TimeEntry {
  id: string;
  kind: EntryKind;
  /** Epoch-Millisekunden */
  start: number;
  /** Epoch-Millisekunden, `null` = läuft noch */
  end: number | null;
  /** Nur für Arbeit: automatisch per Standort ermittelt oder manuell gesetzt */
  place?: Place | null;
  /** true, wenn der Ort automatisch per GPS bestimmt wurde */
  placeAuto?: boolean;
  /** Notiz – bei Uni z. B. Fach/Modul */
  note?: string;
  updatedAt?: number;
  /** automatisch per Geofence gestempelt */
  source?: 'geofence';
  /** IDs der nativen Stempel-Ereignisse – für „Rückgängig“ aus der Benachrichtigung */
  startEventId?: string;
  endEventId?: string;
}

export type AbsenceType = 'urlaub' | 'krank' | 'sonderurlaub' | 'feiertag' | 'abbau';

export interface Absence {
  id: string;
  type: AbsenceType;
  /** YYYY-MM-DD (inklusive) */
  start: string;
  /** YYYY-MM-DD (inklusive) */
  end: string;
  halfDay?: boolean;
  note?: string;
  updatedAt: number;
  /** Event-ID im Gerätekalender nach Synchronisation */
  calendarEventId?: string;
  calendarSyncedAt?: number;
}

/** Arbeitsplan, gültig ab `validFrom` bis zum nächsten Plan. */
export interface WorkPlan {
  id: string;
  validFrom: string;
  /** Sollstunden je Wochentag, Index 0 = Montag … 6 = Sonntag */
  hours: number[];
}

/** Manuelle Korrektur des Überstundensaldos (z. B. Startsaldo, Auszahlung). */
export interface OvertimeAdjustment {
  id: string;
  date: string;
  minutes: number;
  note?: string;
}

export interface OfficeLocation {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Radius in Metern */
  radius: number;
}

export type ThemeMode = 'system' | 'light' | 'dark';

/** Automatisch stempeln beim Betreten/Verlassen eines Büro-Standorts */
export interface GeofenceSettings {
  enabled: boolean;
  /** Minuten, die zum Ankunftszeitpunkt addiert werden (Weg vom Auto ins Büro) */
  delayInMin: number;
  /** Minuten, die vom Verlassenszeitpunkt abgezogen werden (Weg vom Büro zum Auto) */
  delayOutMin: number;
  /** Wochentage fürs Einstempeln, 0 = Montag */
  days: number[];
  /** Uhrzeitfenster fürs Einstempeln */
  inFrom: string;
  inUntil: string;
}

export interface NotifySettings {
  /** Bestätigung nach automatischem Stempeln */
  geofence: boolean;
  /** Sollzeit erreicht */
  target: boolean;
  /** 6 h ohne 30 min / 9 h ohne 45 min Pause */
  breaks: boolean;
  /** abends noch eingestempelt */
  forgot: boolean;
  forgotAt: string;
}

export interface Settings {
  /** Bundesland-Kürzel, z. B. NW */
  state: string;
  vacationDaysPerYear: number;
  vacationCarryOver: boolean;
  lunchStart: string;
  lunchEnd: string;
  offices: OfficeLocation[];
  autoLocation: boolean;
  defaultPlace: Place;
  /** Gerätekalender für Abwesenheiten; `null` = noch nie gewählt (dann wird „Arbeit“ vorgeschlagen), '' = aus */
  calendarId: string | null;
  calendarIncludeHolidays: boolean;
  geofence: GeofenceSettings;
  notify: NotifySettings;
  theme: ThemeMode;
}

export interface AppData {
  version: 1;
  entries: TimeEntry[];
  absences: Absence[];
  plans: WorkPlan[];
  adjustments: OvertimeAdjustment[];
  settings: Settings;
  /** Event-IDs gelöschter, bereits synchronisierter Kalendertermine – werden beim nächsten Sync entfernt */
  pendingCalendarDeletes: string[];
}

export const ABSENCE_LABELS: Record<AbsenceType, string> = {
  urlaub: 'Urlaub',
  krank: 'Krankheit',
  sonderurlaub: 'Sonderurlaub',
  feiertag: 'Feiertag',
  abbau: 'Überstundenabbau',
};

export const ABSENCE_ICONS: Record<AbsenceType, string> = {
  urlaub: 'beach',
  krank: 'sick',
  sonderurlaub: 'gift',
  feiertag: 'star',
  abbau: 'trending_down',
};

/** Abwesenheiten, die den Soll-Tag gutschreiben. Überstundenabbau schreibt nichts gut. */
export const ABSENCE_CREDITS: Record<AbsenceType, boolean> = {
  urlaub: true,
  krank: true,
  sonderurlaub: true,
  feiertag: true,
  abbau: false,
};

export const PLACE_LABELS: Record<Place, string> = {
  buero: 'Büro',
  homeoffice: 'Homeoffice',
};

export function defaultSettings(): Settings {
  return {
    state: 'NW',
    vacationDaysPerYear: 30,
    vacationCarryOver: true,
    lunchStart: '11:30',
    lunchEnd: '12:00',
    offices: [],
    autoLocation: true,
    defaultPlace: 'homeoffice',
    calendarId: null,
    calendarIncludeHolidays: false,
    geofence: { enabled: false, delayInMin: 5, delayOutMin: 5, days: [0, 1, 2, 3, 4], inFrom: '05:00', inUntil: '13:00' },
    notify: { geofence: true, target: true, breaks: true, forgot: true, forgotAt: '20:00' },
    theme: 'system',
  };
}

export function emptyData(): AppData {
  return {
    version: 1,
    entries: [],
    absences: [],
    plans: [],
    adjustments: [],
    settings: defaultSettings(),
    pendingCalendarDeletes: [],
  };
}

export function uid(): string {
  return crypto.randomUUID();
}
