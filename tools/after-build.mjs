// Lizenzen der gebündelten Pakete in die App-Assets kopieren (Link unter Mehr → Open-Source-Lizenzen)
import { copyFileSync, existsSync } from 'node:fs';

const src = 'dist/stempeluhr/3rdpartylicenses.txt';
if (existsSync(src)) copyFileSync(src, 'dist/stempeluhr/browser/3rdpartylicenses.txt');
