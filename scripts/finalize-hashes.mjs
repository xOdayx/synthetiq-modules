// Updates the SHA-256 values for every module: entry and icon hashes in each
// manifest, then manifest and icon hashes in index.json.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const write = (p, data) => writeFileSync(p, JSON.stringify(data, null, 2) + '\n');
const index = JSON.parse(readFileSync('index.json', 'utf8'));
for (const m of index.modules) {
  const manifest = JSON.parse(readFileSync(m.manifest.path, 'utf8'));
  manifest.entry.sha256 = sha256(manifest.entry.path);
  if (manifest.icon) manifest.icon.sha256 = sha256(manifest.icon.path);
  write(m.manifest.path, manifest);
  m.manifest.sha256 = sha256(m.manifest.path);
  if (m.icon) m.icon.sha256 = sha256(m.icon.path);
}
write('index.json', index);
console.log(JSON.stringify({ ok: true, modules: index.modules.length }));
