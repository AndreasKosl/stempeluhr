import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Calc } from './core/calc';
import { NativeBridge } from './core/native-bridge';
import { Store } from './core/store';
import { Ui } from './core/ui';
import { Updates } from './core/updates';
import { Icon } from './shared/icon';
import { Sheet } from './shared/sheet';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected ui = inject(Ui);
  protected calc = inject(Calc);
  private store = inject(Store);
  // Früh instanziieren, damit Update-Benachrichtigungen auf jeder Seite ankommen
  private updates = inject(Updates);
  private bridge = inject(NativeBridge);

  protected readonly tabs = [
    { path: '/heute', label: 'Heute', icon: 'timer' },
    { path: '/uebersicht', label: 'Übersicht', icon: 'chart' },
    { path: '/abwesenheiten', label: 'Abwesend', icon: 'event' },
    { path: '/uni', label: 'Uni', icon: 'school' },
    { path: '/einstellungen', label: 'Mehr', icon: 'settings' },
  ];

  constructor() {
    this.bridge.init();
    effect(() => {
      const theme = this.store.data().settings.theme;
      const root = document.documentElement;
      if (theme === 'system') root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', theme);
      const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#111418' : '#f8f9ff');
      // Symbole in Status- und Navigationsleiste passend zum App-Design (nicht nur zum System)
      if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
    });
  }
}
