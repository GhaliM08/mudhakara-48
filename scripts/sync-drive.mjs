#!/usr/bin/env node
// Google Drive → local sources sync.
// Walks the Drive root folder recursively with the `gdrive` CLI, downloads every
// file into ./sources/<subject>/..., and writes ./sources/manifest.json, which the
// content pipeline and the website use to cite the original file (name + Drive link).
//
// Usage: node scripts/sync-drive.mjs [--dry]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, statSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(ROOT, 'content', 'drive.config.json'), 'utf8'));
const OUT = join(ROOT, 'sources');
const DRY = process.argv.includes('--dry');

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function gd(...args) {
  for (let attempt = 1; ; attempt++) {
    try {
      return execFileSync('gdrive', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      const msg = String(e.stderr || e.message);
      if (attempt < 6 && /rateLimit|Quota exceeded|429|503/i.test(msg)) { sleep(2000 * 2 ** attempt); continue; }
      throw e;
    }
  }
}
const ls = (id) => JSON.parse(gd('readonly', 'ls', id, '--json') || '[]');
const safe = (s) => s.replace(/[<>:"/\\|?*]/g, '_').trim();
const norm = (s) => s.replace(/\s+/g, ' ').trim();

const excluded = new Set(config.excludeFolders.map(norm));
const manifest = { rootFolderId: config.rootFolderId, syncedAt: new Date().toISOString(), excluded: config.excludeFolders, files: [] };

function walk(folderId, relParts, subjectFolder) {
  for (const item of ls(folderId)) {
    if (item.mimeType === 'application/vnd.google-apps.folder') {
      if (!relParts.length && excluded.has(norm(item.name))) {
        console.log(`⛔ skipped excluded subject: ${item.name}`);
        continue;
      }
      walk(item.id, [...relParts, safe(item.name)], subjectFolder ?? item.name);
      continue;
    }
    if (!subjectFolder) continue; // ignore loose files in the root
    const rel = join(...relParts, safe(item.name));
    const local = join(OUT, rel);
    const entry = {
      id: item.id,
      name: item.name,
      subjectFolder,
      path: rel.replace(/\\/g, '/'),
      mimeType: item.mimeType,
      modifiedTime: item.modifiedTime,
      url: `https://drive.google.com/file/d/${item.id}/view`,
    };
    manifest.files.push(entry);
    if (DRY) { console.log('·', rel); continue; }
    if (existsSync(local) && statSync(local).size > 0) { console.log('✓ (cached)', rel); continue; }
    mkdirSync(dirname(local), { recursive: true });
    try {
      if (item.mimeType.startsWith('application/vnd.google-apps.')) {
        gd('readonly', 'export', item.id, `"${local}.pdf"`, '--format', 'pdf');
        entry.path += '.pdf';
      } else {
        gd('readonly', 'download', item.id, '--out', `"${local}"`);
      }
      console.log('↓', rel);
    } catch (e) {
      entry.error = String(e.message).slice(0, 300);
      console.error('✗', rel, entry.error);
    }
  }
}

walk(config.rootFolderId, [], null);
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`\nDone: ${manifest.files.length} files → sources/manifest.json`);
