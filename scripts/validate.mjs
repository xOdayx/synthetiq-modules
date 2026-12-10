// Checks index.json against the files in this repository: every listed file
// exists, its SHA-256 matches, and each manifest agrees with its index entry.
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';

const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const index = JSON.parse(readFileSync('index.json', 'utf8'));
const errors = [];
const checkFile = (owner, key, f) => {
  if (!f || !f.path) return errors.push(`${owner}: missing ${key}`);
  if (!existsSync(f.path)) return errors.push(`${owner}: ${f.path} not found`);
  if (sha256(f.path) !== f.sha256) errors.push(`${owner}: ${key} hash mismatch for ${f.path}`);
};
if (index.schemaVersion !== 1) errors.push('schemaVersion must be 1');
const ids = new Set();
for (const m of index.modules) {
  if (ids.has(m.id)) errors.push(`duplicate id ${m.id}`);
  ids.add(m.id);
  checkFile(m.id, 'manifest', m.manifest);
  if (m.icon) checkFile(m.id, 'icon', m.icon);
  if (!existsSync(m.manifest?.path || '')) continue;
  const manifest = JSON.parse(readFileSync(m.manifest.path, 'utf8'));
  checkFile(m.id, 'entry', manifest.entry);
  if (manifest.icon) checkFile(m.id, 'manifest icon', manifest.icon);
  for (const key of ['id', 'familyID', 'version', 'contentType', 'name', 'releaseTrack']) {
    if (manifest[key] !== m[key]) errors.push(`${m.id}: manifest ${key} is ${manifest[key]}, index says ${m[key]}`);
  }
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(JSON.stringify({ ok: true, modules: index.modules.length }));
