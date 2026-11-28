import { Capacitor, PermissionState, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { GeofenceSettings, NotifySettings, OfficeLocation, Place } from '../core/models';

/** Gegenstück zu android/app/src/main/java/io/github/andreaskosl/stempeluhr/StempelPlugin.java */

export type StempelPermission = 'calendar' | 'location' | 'backgroundLocation' | 'notifications';
export type StempelPermissions = Record<StempelPermission, PermissionState>;

export interface DeviceCalendar {
  id: string;
  name: string;
  account: string;
  color: string;
  primary: boolean;
}

export interface AllDayEvent {
  calendarId: string;
  /** bekannte Event-ID; fehlt sie oder ist der Termin weg, wird angelegt bzw. ein gleicher übernommen */
  eventId?: string;
  title: string;
  description: string;
  /** YYYY-MM-DD */
  start: string;
  /** YYYY-MM-DD, exklusiv */
  end: string;
  adopt?: boolean;
}

/** Vom nativen Geofence erzeugt, von Angular übernommen */
export interface NativeEvent {
  id: string;
  type: 'kommen' | 'gehen' | 'undo';
  /** Stempelzeit in Epoch-ms (Verzögerung bereits eingerechnet) */
  at: number;
  createdAt: number;
  place?: Place;
  office?: string;
  /** bei undo: ID des zurückgenommenen Ereignisses */
  ref?: string;
}

export interface Reminder {
  id: number;
  at: number;
  title: string;
  text: string;
}

export interface NativeSnapshot {
  geofence: GeofenceSettings;
  offices: OfficeLocation[];
  notify: NotifySettings;
  /** Soll, bereits gearbeitete Zeit und Pausen je Tag (heute + 14 Tage) für vorläufige Erinnerungen */
  days: Record<string, { targetMin: number; workedMin: number; pauseMin: number }>;
  running: { start: number; place: Place; eventId?: string } | null;
  reminders: Reminder[];
}

export interface NativeStatus {
  /** 'active' | 'disabled' | 'error: …' */
  geofence: string;
  exactAlarms: boolean;
}

export interface StempelPlugin {
  checkPermissions(): Promise<StempelPermissions>;
  requestPermissions(o: { permissions: StempelPermission[] }): Promise<StempelPermissions>;
  openAppSettings(): Promise<void>;

  listCalendars(): Promise<{ calendars: DeviceCalendar[] }>;
  upsertAllDayEvent(e: AllDayEvent): Promise<{ eventId: string; action: 'created' | 'updated' | 'adopted' }>;
  deleteEvent(o: { eventId: string }): Promise<{ deleted: boolean }>;

  configure(s: NativeSnapshot): Promise<NativeStatus>;
  takePendingEvents(): Promise<{ events: NativeEvent[] }>;
  getStatus(): Promise<NativeStatus>;
  addListener(event: 'pendingEvents', fn: () => void): Promise<PluginListenerHandle>;
}

/**
 * Für Playwright-Tests im Browser: `window.__stempelFake` ersetzt das native Plugin.
 * Ohne Fake gibt es im Browser keine nativen Funktionen.
 */
declare global {
  interface Window {
    __stempelFake?: Partial<StempelPlugin>;
  }
}

const fake = () => window.__stempelFake;

/** true in der Android-App (oder im Test mit Fake) */
export const nativeAvailable = () => Capacitor.isNativePlatform() || !!fake();

const web = new Proxy({} as StempelPlugin, {
  get: (_t, prop: string | symbol) => {
    // kein Thenable – Capacitor lädt die Web-Implementierung per await
    if (typeof prop !== 'string' || prop === 'then') return undefined;
    const f = fake()?.[prop as keyof StempelPlugin] as ((...a: unknown[]) => unknown) | undefined;
    if (f) return f;
    return () => Promise.reject(new Error('Nur in der Android-App verfügbar'));
  },
});

export const Stempel = registerPlugin<StempelPlugin>('Stempel', { web: () => web });
