import { Capacitor, PermissionState, registerPlugin } from '@capacitor/core';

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

export interface StempelPlugin {
  checkPermissions(): Promise<StempelPermissions>;
  requestPermissions(o: { permissions: StempelPermission[] }): Promise<StempelPermissions>;
  openAppSettings(): Promise<void>;

  listCalendars(): Promise<{ calendars: DeviceCalendar[] }>;
  upsertAllDayEvent(e: AllDayEvent): Promise<{ eventId: string; action: 'created' | 'updated' | 'adopted' }>;
  deleteEvent(o: { eventId: string }): Promise<{ deleted: boolean }>;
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
