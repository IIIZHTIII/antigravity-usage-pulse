import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const targetDir = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'usage-pulse');

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

const required = [
  path.join(root, 'plugin.json'),
  path.join(root, 'mcp_config.json'),
  path.join(root, 'ui', 'app.html'),
  path.join(root, 'server', 'index.mjs'),
];

for (const f of required) {
  if (!fs.existsSync(f)) {
    console.error(`Missing required runtime artifact: ${f}. Run "npm run build" first.`);
    process.exit(1);
  }
}

fs.mkdirSync(targetDir, { recursive: true });
fs.copyFileSync(path.join(root, 'plugin.json'), path.join(targetDir, 'plugin.json'));
fs.copyFileSync(path.join(root, 'mcp_config.json'), path.join(targetDir, 'mcp_config.json'));
copyDir(path.join(root, 'assets'), path.join(targetDir, 'assets'));
copyDir(path.join(root, 'skills'), path.join(targetDir, 'skills'));

fs.mkdirSync(path.join(targetDir, 'ui'), { recursive: true });
fs.mkdirSync(path.join(targetDir, 'server'), { recursive: true });
fs.copyFileSync(path.join(root, 'ui', 'app.html'), path.join(targetDir, 'ui', 'app.html'));
fs.copyFileSync(path.join(root, 'server', 'index.mjs'), path.join(targetDir, 'server', 'index.mjs'));


console.log(`Deployed usage-pulse to ${targetDir}`);
console.log(`  - ui/app.html:      ${(fs.statSync(path.join(targetDir, 'ui', 'app.html')).size / 1024).toFixed(1)} KB`);
console.log(`  - server/index.mjs: ${(fs.statSync(path.join(targetDir, 'server', 'index.mjs')).size / 1024).toFixed(1)} KB`);
