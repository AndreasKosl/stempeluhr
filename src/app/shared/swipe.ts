import { ApplicationRef, Directive, ElementRef, inject, output } from '@angular/core';

/** Ab diesem Anteil der Breite wird gewechselt – oder früher bei einem schnellen Wisch */
const DISTANCE_RATIO = 0.3;
const FLICK_DISTANCE = 30;
const FLICK_SPEED = 0.35; // px/ms
const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.3, 1)';

/**
 * Seitenweises Blättern per Touch (Karussell). Die Direktive sitzt auf einem Streifen,
 * der neben der aktuellen Seite links die vorherige und rechts die nächste Seite enthält
 * (per CSS außerhalb des sichtbaren Bereichs). Der Streifen folgt dem Finger, sodass die
 * Nachbarseite nahtlos hereingleitet. Am Ende der Animation wird `swipe` mit +1 (weiter)
 * bzw. -1 (zurück) ausgelöst, synchron neu gerendert und der Streifen zurückgesetzt –
 * die neue aktuelle Seite steht damit exakt dort, wo eben noch die Nachbarseite war.
 * Vertikales Scrollen bleibt dem Browser überlassen (touch-action: pan-y).
 */
@Directive({
  selector: '[appSwipe]',
  exportAs: 'appSwipe',
  host: {
    style: 'touch-action: pan-y pinch-zoom',
    '(pointerdown)': 'onDown($event)',
    '(pointermove)': 'onMove($event)',
    '(pointerup)': 'onUp($event)',
    '(pointercancel)': 'onCancel()',
  },
})
export class Swipe {
  readonly swipe = output<1 | -1>();

  private el: HTMLElement = inject(ElementRef).nativeElement;
  private appRef = inject(ApplicationRef);
  private id: number | null = null;
  private x0 = 0;
  private y0 = 0;
  private dx = 0;
  /** Letzte Bewegungsproben für die Wischgeschwindigkeit */
  private samples: { x: number; t: number }[] = [];
  private lock: 'h' | 'v' | null = null;
  private busy = false;
  private swallowClick = false;

  constructor() {
    // Nach einem Wisch darf kein Tipp auf einen Tag/Button durchrutschen
    this.el.addEventListener(
      'click',
      (e) => {
        if (!this.swallowClick) return;
        this.swallowClick = false;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );
  }

  /** Programmatisch blättern (z. B. Pfeil-Buttons) – mit derselben Animation */
  go(dir: 1 | -1) {
    if (this.busy || this.id !== null) return;
    this.animateTo(0, dir, 260, 'cubic-bezier(0.4, 0, 0.2, 1)');
  }

  protected onDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' || !e.isPrimary || this.busy) return;
    this.id = e.pointerId;
    this.x0 = e.clientX;
    this.y0 = e.clientY;
    this.dx = 0;
    this.samples = [{ x: e.clientX, t: e.timeStamp }];
    this.lock = null;
    this.swallowClick = false;
  }

  protected onMove(e: PointerEvent) {
    if (e.pointerId !== this.id) return;
    const dx = e.clientX - this.x0;
    const dy = e.clientY - this.y0;
    if (!this.lock) {
      if (Math.hypot(dx, dy) < 10) return;
      this.lock = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      if (this.lock === 'h') this.el.setPointerCapture(e.pointerId);
    }
    if (this.lock !== 'h') return;
    // Ab dem Einrasten 1:1 mitziehen, ohne Sprung um die Totzone
    this.dx = dx;
    this.samples.push({ x: e.clientX, t: e.timeStamp });
    if (this.samples.length > 5) this.samples.shift();
    this.el.style.transform = `translate3d(${dx}px, 0, 0)`;
  }

  protected onUp(e: PointerEvent) {
    if (e.pointerId !== this.id) return;
    const horizontal = this.lock === 'h';
    const dx = this.dx;
    const velocity = this.velocity(e);
    this.id = null;
    this.lock = null;
    if (!horizontal) return;
    this.swallowClick = true;
    setTimeout(() => (this.swallowClick = false), 400);

    const width = this.el.clientWidth;
    // Wischrichtung aus Strecke, bei schnellem Wisch aus der Geschwindigkeit
    let dir: 1 | -1 | 0 = 0;
    if (Math.abs(velocity) > FLICK_SPEED && Math.abs(dx) > FLICK_DISTANCE && Math.sign(velocity) === Math.sign(dx)) {
      dir = dx < 0 ? 1 : -1;
    } else if (Math.abs(dx) > width * DISTANCE_RATIO) {
      dir = dx < 0 ? 1 : -1;
    }

    const target = dir ? -dir * width : 0;
    const remaining = Math.abs(target - dx);
    // Restweg mit etwa der Fingergeschwindigkeit, aber in vernünftigen Grenzen
    const speed = Math.max(Math.abs(velocity), 1.2);
    const duration = Math.min(320, Math.max(140, remaining / speed));
    this.animateTo(dx, dir, duration, EASE_OUT);
  }

  protected onCancel() {
    if (this.id === null) return;
    const wasH = this.lock === 'h';
    const dx = this.dx;
    this.id = null;
    this.lock = null;
    if (wasH) this.animateTo(dx, 0, 180, EASE_OUT);
  }

  private velocity(e: PointerEvent) {
    const s = [...this.samples, { x: e.clientX, t: e.timeStamp }];
    const first = s.find((p) => e.timeStamp - p.t < 100) ?? s[0];
    const dt = e.timeStamp - first.t;
    return dt > 0 ? (e.clientX - first.x) / dt : 0;
  }

  /** Von `from` (px) zur Zielposition gleiten; bei dir ≠ 0 anschließend umschalten */
  private animateTo(from: number, dir: 1 | -1 | 0, duration: number, easing: string) {
    const el = this.el;
    const to = dir ? -dir * el.clientWidth : 0;
    const finish = () => {
      if (dir) {
        this.swipe.emit(dir);
        // Neue Inhalte sofort rendern, bevor der Streifen zurückspringt – sonst flackert es
        this.appRef.tick();
      }
      el.style.transform = '';
      this.busy = false;
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || from === to) {
      finish();
      return;
    }
    this.busy = true;
    el.style.transform = `translate3d(${to}px, 0, 0)`;
    const anim = el.animate([{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${to}px, 0, 0)` }], {
      duration,
      easing,
    });
    anim.finished.then(finish, finish);
  }
}
