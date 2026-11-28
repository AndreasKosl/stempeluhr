import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { routes } from './app.routes';

registerLocaleData(localeDe);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Hash-Routing: die App wird aus den lokalen Assets der Android-Hülle geladen
    provideRouter(routes, withComponentInputBinding(), withHashLocation()),
    { provide: LOCALE_ID, useValue: 'de-DE' },
  ],
};
