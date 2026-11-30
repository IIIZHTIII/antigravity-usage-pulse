import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

fs.mkdirSync(path.join(root, 'ui'), { recursive: true });
fs.mkdirSync(path.join(root, 'server'), { recursive: true });

fs.copyFileSync(path.join(root, 'dist', 'ui', 'index.html'), path.join(root, 'ui', 'app.html'));
fs.copyFileSync(path.join(root, 'dist', 'server', 'index.mjs'), path.join(root, 'server', 'index.mjs'));


console.log('Synced prebuilt runtime bundles for usage-pulse.');
