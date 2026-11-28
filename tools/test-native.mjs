// Native Funktionen im Browser prüfen: window.__stempelFake ersetzt das Android-Plugin.
// Geofence-Warteschlange (inkl. Verzögerungen + Rückgängig), Snapshot/Erinnerungen, Kalender-Sync.
import { launch, shot, BASE, BACKUP } from './pixel.mjs';

const { browser, page, errors } = await launch();
const M = 60_000;
const at = (hhmm) => new Date(`2026-11-23T${hhmm}:00+01:00`).getTime();
let failed = 0;
const check = (label, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${label}${extra ? ' → ' + extra : ''}`);
  if (!ok) failed++;
};

await page.addInitScript(() => {
  const log = (window.__fakeLog = { calls: [], snapshots: [], events: new Map(), nextId: 100 });
  window.__fakeQueue = [];
  const listeners = [];
  window.__fakeEmit = () => listeners.forEach((f) => f());
  const ok = (v) => Promise.resolve(v);
  window.__stempelFake = {
    checkPermissions: () => ok({ calendar: 'granted', location: 'granted', backgroundLocation: 'granted', notifications: 'granted' }),
    requestPermissions: () => window.__stempelFake.checkPermissions(),
    openAppSettings: () => ok(),
    listCalendars: () => ok({ calendars: [
      { id: '3', name: 'Privat', account: 'me@example.com', color: '#ff0000', primary: true },
      { id: '7', name: 'Arbeit', account: 'me@example.com', color: '#0000ff', primary: false },
    ] }),
    upsertAllDayEvent: (e) => {
      log.calls.push({ m: 'upsert', ...e });
      const id = e.eventId && log.events.has(e.eventId) ? e.eventId : String(log.nextId++);
      const action = id === e.eventId ? 'updated' : 'created';
      log.events.set(id, e);
      return ok({ eventId: id, action });
    },
    deleteEvent: ({ eventId }) => {
      log.calls.push({ m: 'delete', eventId });
      return ok({ deleted: log.events.delete(eventId) });
    },
    configure: (s) => {
      log.snapshots.push(JSON.parse(JSON.stringify(s)));
      return ok({ geofence: s.geofence.enabled ? 'active' : 'disabled', exactAlarms: true });
    },
    getStatus: () => ok({ geofence: 'active', exactAlarms: true }),
    takePendingEvents: () => ok({ events: window.__fakeQueue.splice(0) }),
    addListener: (_n, fn) => {
      listeners.push(fn);
      return ok({ remove: () => ok() });
    },
  };
});

await page.clock.install({ time: new Date(at('07:00')) });
await page.goto(`${BASE}/#/einstellungen`);
await page.setInputFiles('input[type=file]', BACKUP);
await page.getByRole('button', { name: 'Importieren' }).click();
await page.waitForTimeout(500);

const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('stempeluhr.data.v1')));
const fake = () => page.evaluate(() => ({ calls: window.__fakeLog.calls, snapshots: window.__fakeLog.snapshots }));
const lastSnap = async () => (await fake()).snapshots.at(-1);
const toast = () => page.locator('.snackbar span').innerText().catch(() => '(kein Toast)');
const settle = async (ms = 2500) => {
  await page.clock.runFor(ms);
  await page.waitForTimeout(200);
};

// ---- Kalender: „Arbeit“ wird automatisch gewählt und alle Abwesenheiten eingetragen ----
await page.evaluate(() => dispatchEvent(new Event('focus')));
await settle(3000);
let d = await data();
check('Kalender „Arbeit“ vorgewählt', d.settings.calendarId === '7', `calendarId=${d.settings.calendarId}`);
const relevant = d.absences.filter((a) => a.type !== 'feiertag');
const upserts = (await fake()).calls.filter((c) => c.m === 'upsert');
check('Alle Abwesenheiten (ohne Feiertage) eingetragen', upserts.length === relevant.length, `${upserts.length}/${relevant.length}`);
check('Alle als synchron markiert', d.absences.filter((a) => a.type !== 'feiertag').every((a) => a.calendarEventId && a.calendarSyncedAt > a.updatedAt));
check('Ganztägig, Ende exklusiv', upserts.every((u) => u.end > u.start && u.calendarId === '7'), JSON.stringify(upserts[0]));
await page.locator('#cal').scrollIntoViewIfNeeded();
await shot(page, '30-kalender');

// ---- Geofence einschalten ----
const hasOffice = d.settings.offices.length > 0;
if (!hasOffice) {
  await page.evaluate(() => {
    const k = 'stempeluhr.data.v1';
    const x = JSON.parse(localStorage.getItem(k));
    x.settings.offices = [{ id: 'o1', name: 'Büro', lat: 52.5, lon: 13.4, radius: 150 }];
    localStorage.setItem(k, JSON.stringify(x));
  });
  await page.reload();
  await settle();
}
await page.getByText('Beim Betreten und Verlassen des Büros').click();
await settle(1000);
d = await data();
check('Geofence aktiviert, Standard-Verzögerungen 5/5', d.settings.geofence.enabled && d.settings.geofence.delayInMin === 5 && d.settings.geofence.delayOutMin === 5);
await page.fill('#gf-in', '7');
await page.fill('#gf-out', '4');
await settle(1000);
let snap = await lastSnap();
check('Snapshot enthält Geofence + Büros', snap.geofence.enabled && snap.geofence.delayInMin === 7 && snap.offices.length > 0, JSON.stringify(snap.geofence));
check('Snapshot: Soll je Tag für 15 Tage', Object.keys(snap.days).length === 15, JSON.stringify(snap.days['2026-11-23']));
await page.getByText('Automatisch stempeln', { exact: true }).scrollIntoViewIfNeeded();
await shot(page, '31-automatisch-stempeln');
await page.getByText('Benachrichtigungen', { exact: true }).scrollIntoViewIfNeeded();
await shot(page, '32-benachrichtigungen');

// ---- Geofence „kommen“ bei geschlossener App: Ereignis liegt beim Start in der Warteschlange ----
await page.goto(`${BASE}/#/heute`);
await page.evaluate((t) => window.__fakeQueue.push({ id: 'k1', type: 'kommen', at: t, createdAt: t, place: 'buero', office: 'Büro' }), at('07:49'));
await page.evaluate(() => window.__fakeEmit());
await settle(1000);
d = await data();
let w = d.entries.find((e) => e.startEventId === 'k1');
check('Einstempeln übernommen (Zeit inkl. Verzögerung)', !!w && w.start === at('07:49') && w.end === null && w.place === 'buero', w && new Date(w.start).toISOString());
console.log('  Toast:', await toast());
snap = await lastSnap();
check('Snapshot: läuft seit 07:49 mit Event-ID', snap.running?.start === at('07:49') && snap.running?.eventId === 'k1');
const ids = snap.reminders.map((r) => r.id).sort();
check('Erinnerungen: Soll, 6 h, 9 h, vergessen', JSON.stringify(ids) === JSON.stringify([101, 102, 103, 104]), JSON.stringify(snap.reminders.map((r) => [r.id, new Date(r.at).toTimeString().slice(0, 5)])));
const r6 = snap.reminders.find((r) => r.id === 102);
check('Pausen-Erinnerung um 13:49', r6 && r6.at === at('13:49'));
await shot(page, '33-auto-eingestempelt');

// Pause eintragen → Erinnerungen werden neu berechnet
await page.clock.setSystemTime(new Date(at('11:00')));
await page.getByRole('button', { name: /Pause 11:30/ }).click();
await settle(1000);
snap = await lastSnap();
check('Nach 30-min-Pause keine 6-h-Erinnerung mehr', !snap.reminders.some((r) => r.id === 102), JSON.stringify(snap.reminders.map((r) => r.id)));

// ---- „gehen“ live (App offen) ----
await page.clock.setSystemTime(new Date(at('16:20')));
await page.evaluate((t) => { window.__fakeQueue.push({ id: 'g1', type: 'gehen', at: t, createdAt: t }); window.__fakeEmit(); }, at('16:16'));
await settle(1000);
d = await data();
w = d.entries.find((e) => e.startEventId === 'k1');
check('Ausstempeln übernommen', w.end === at('16:16') && w.endEventId === 'g1', w.end && new Date(w.end).toISOString());
snap = await lastSnap();
check('Snapshot: nichts läuft, keine Erinnerungen', snap.running === null && snap.reminders.length === 0);

// ---- Rückgängig nach Übernahme: Ausstempeln zurücknehmen ----
await page.evaluate(() => { window.__fakeQueue.push({ id: 'u1', type: 'undo', ref: 'g1', at: Date.now(), createdAt: Date.now() }); window.__fakeEmit(); });
await settle(1000);
d = await data();
w = d.entries.find((e) => e.startEventId === 'k1');
check('Ausstempeln zurückgenommen → läuft wieder', w.end === null && !w.endEventId);
console.log('  Toast:', await toast());
await page.getByRole('button', { name: 'Ausstempeln' }).click();
await settle(500);

// ---- Rückgängig im selben Stapel: nichts wird gestempelt ----
const before = (await data()).entries.length;
await page.evaluate((t) => {
  window.__fakeQueue.push({ id: 'k2', type: 'kommen', at: t, createdAt: t, place: 'buero' });
  window.__fakeQueue.push({ id: 'u2', type: 'undo', ref: 'k2', at: t + 60000, createdAt: t + 60000 });
  window.__fakeEmit();
}, at('16:40'));
await settle(1000);
check('kommen + undo im selben Stapel heben sich auf', (await data()).entries.length === before);

// ---- Doppeltes „kommen“ bei laufender Zeit wird ignoriert ----
await page.getByRole('button', { name: 'Einstempeln' }).click();
await settle(500);
const n1 = (await data()).entries.length;
await page.evaluate((t) => { window.__fakeQueue.push({ id: 'k3', type: 'kommen', at: t, createdAt: t, place: 'buero' }); window.__fakeEmit(); }, at('16:45'));
await settle(1000);
check('kommen bei laufender Arbeitszeit ignoriert', (await data()).entries.length === n1);
await page.getByRole('button', { name: 'Ausstempeln' }).click();

// ---- Abwesenheit ändern und löschen → Kalender folgt ----
await page.goto(`${BASE}/#/abwesenheiten`);
await settle(500);
const calls0 = (await fake()).calls.length;
await page.locator('.fab').click();
await page.fill('#ae-from', '2026-12-28');
await page.fill('#ae-to', '2026-12-30');
await page.getByRole('button', { name: 'Speichern' }).click();
await settle(2500);
let calls = (await fake()).calls.slice(calls0);
const created = calls.find((c) => c.m === 'upsert' && c.start === '2026-12-28');
check('Neue Abwesenheit eingetragen', created && created.end === '2026-12-31' && created.title === 'Urlaub', JSON.stringify(created));
d = await data();
const abs = d.absences.find((a) => a.start === '2026-12-28');
await page.getByText('28.12.', { exact: false }).first().click().catch(() => {});
await page.locator('app-absence-editor').waitFor({ timeout: 3000 }).catch(() => {});
if (await page.locator('app-absence-editor').count()) {
  await page.fill('#ae-note', 'Zwischen den Jahren');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await settle(2500);
  calls = (await fake()).calls.slice(calls0);
  const upd = calls.filter((c) => c.m === 'upsert' && c.start === '2026-12-28').at(-1);
  check('Änderung aktualisiert denselben Termin', upd?.eventId === abs.calendarEventId && upd.description.startsWith('Zwischen den Jahren'), JSON.stringify(upd));
  await page.getByText('28.12.', { exact: false }).first().click();
  await page.locator('app-absence-editor button.text').first().click(); // Löschen
  await page.getByRole('button', { name: 'Löschen' }).click();
  await settle(2500);
  calls = (await fake()).calls.slice(calls0);
  check('Löschen entfernt den Termin', calls.some((c) => c.m === 'delete' && c.eventId === abs.calendarEventId));
  d = await data();
  check('Keine offenen Löschungen', d.pendingCalendarDeletes.length === 0);
} else {
  check('Abwesenheit zum Bearbeiten gefunden', false);
}
await shot(page, '34-abwesenheiten');

console.log('Errors:', errors);
console.log(failed ? `${failed} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
await browser.close();
process.exit(failed ? 1 : 0);
