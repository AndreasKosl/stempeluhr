import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.andreaskosl.stempeluhr',
  appName: 'Stempeluhr',
  webDir: 'dist/stempeluhr/browser',
  android: {
    // Release-APKs werden per Hand installiert – kein Mixed Content, keine Web-Debugging-Brücke
    webContentsDebuggingEnabled: false,
  },
};

export default config;
