// Übersicht: Wischen zwischen Zeiträumen (Karussell). Prüft, dass Filter/Pfeile stillstehen,
// die Nachbarseite beim Ziehen sichtbar ist und beim Umschalten kein Frame mit altem Inhalt aufblitzt.
import { launch, shot, BASE, BACKUP } from './pixel.mjs';
const { browser, page, errors } = await launch();
await page.goto(`${BASE}/#/einstellungen`);
await page.setInputFiles('input[type=file]', BACKUP);
await page.getByRole('button', { name: 'Importieren' }).click();
await page.waitForTimeout(300);
await page.goto(`${BASE}/#/uebersicht`);
await page.getByRole('button', { name: 'Woche' }).click();
await page.waitForTimeout(300);

const cdp = await page.context().newCDPSession(page);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const title = () => page.locator('.nav-title').innerText();
const boxes = () =>
  page.evaluate(() => ['.segmented', '.nav'].map((s) => JSON.stringify(document.querySelector(s).getBoundingClientRect())));

// Frame-Protokoll: Streifen-Position + erster Tag der aktuellen Seite
await page.evaluate(() => {
  window.__frames = [];
  const loop = () => {
    const strip = document.querySelector('.strip');
    const cur = document.querySelector('.pane:not(.prev):not(.next)');
    const x = new DOMMatrix(getComputedStyle(strip).transform).m41;
    window.__frames.push({ x: Math.round(x), day: cur.querySelector('.day')?.getAttribute('href') });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});

async function drag(dx, { steps = 12, stepMs = 16, holdShot } = {}) {
  const y = 450, x0 = dx < 0 ? 330 : 80;
  await touch('touchStart', x0, y);
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', x0 + (dx * i) / steps, y + i * 0.5);
    await page.waitForTimeout(stepMs);
  }
  if (holdShot) await shot(page, holdShot);
  await touch('touchEnd');
  await page.waitForTimeout(500);
}

const before = await boxes();
const t0 = await title();
console.log('Start:', t0);

// Langsam halb nach links ziehen → Screenshot mitten im Wischen, dann loslassen → nächste Woche
await page.evaluate(() => (window.__frames.length = 0));
await drag(-220, { steps: 20, stepMs: 25, holdShot: '20-wischen-mitte' });
const t1 = await title();
console.log('Nach Wisch links:', t1, t1 !== t0 ? '✓' : '✗');
const frames = await page.evaluate(() => window.__frames);
const startDay = frames[0].day;
const endDay = frames.at(-1).day;
// Kein Frame darf den alten Inhalt in Ruhelage zeigen, nachdem der Streifen bewegt wurde
const moved = frames.findIndex((f) => f.x < -5);
const flash = frames.slice(moved).filter((f) => f.x === 0 && f.day === startDay).length;
console.log('Frames:', frames.length, '· alter Inhalt in Ruhelage nach Bewegung:', flash, flash ? '✗' : '✓', '· neu:', endDay !== startDay ? '✓' : '✗');

const during = await boxes();
console.log('Filter/Pfeile unbewegt:', JSON.stringify(before) === JSON.stringify(during) ? '✓' : '✗');

// Kurzer Ruck reicht nicht → zurückfedern
await drag(-40, { steps: 4, stepMs: 40 });
console.log('Kleiner Zug, bleibt:', (await title()) === t1 ? '✓' : '✗');

// Schneller Flick nach rechts (kurze Strecke) → zurück
await drag(60, { steps: 3, stepMs: 8 });
console.log('Flick rechts:', await title(), (await title()) === t0 ? '✓' : '✗');

// Vertikal scrollen darf nicht blättern
await touch('touchStart', 200, 600);
for (let i = 1; i <= 10; i++) await touch('touchMove', 205, 600 - i * 20);
await touch('touchEnd');
await page.waitForTimeout(400);
console.log('Vertikal, bleibt:', (await title()) === t0 ? '✓' : '✗');

// Pfeil-Button blättert mit derselben Animation
await page.getByRole('button', { name: 'Weiter' }).click();
await page.waitForTimeout(400);
console.log('Pfeil weiter:', (await title()) === t1 ? '✓' : '✗');

// Monat & Jahr
for (const m of ['Monat', 'Jahr']) {
  await page.getByRole('button', { name: m }).click();
  await page.waitForTimeout(200);
  const a = await title();
  await drag(200);
  const b = await title();
  console.log(`${m}: ${a} → ${b}`, a !== b ? '✓' : '✗');
}
await shot(page, '21-jahr-nach-wisch');
console.log('Kein horizontales Scrollen:', (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) ? '✓' : '✗');

console.log(errors.length ? `Fehler: ${errors.join('\n')}` : 'Keine Konsolenfehler');
await browser.close();
