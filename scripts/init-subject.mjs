#!/usr/bin/env node
// Scaffold a new subject from a synced Drive folder.
// Usage: node scripts/init-subject.mjs "<Drive folder name>" <subjectId> [ar|en]
// Creates content/<subjectId>/subject.json with every Drive file of that folder
// registered as a citable source (id, name, path, Drive URL), and adds the
// subject to content/index.json. Existing subject.json files are never overwritten
// (use --sources-only to refresh just the sources list).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const [folder, sid, lang = 'ar'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const sourcesOnly = process.argv.includes('--sources-only');
if (!folder || !sid) { console.error('usage: init-subject.mjs "<folder>" <subjectId> [ar|en]'); process.exit(1); }

const manifest = JSON.parse(readFileSync(join(ROOT, 'sources', 'manifest.json'), 'utf8'));
const files = manifest.files.filter((f) => f.subjectFolder === folder && !f.error);
if (!files.length) { console.error('No synced files for folder', folder); process.exit(1); }

const kindOf = (n) => {
  const s = n.toLowerCase();
  if (/quiz|كويز/.test(s)) return 'quiz';
  if (/ميد|فاينل|final|mid|exam|تجميعات/.test(s)) return 'exam';
  if (/حل|sol|answer/.test(s)) return 'solutions';
  if (/ملخص|summary/.test(s)) return 'summary';
  if (/guide|دليل|شرح/.test(s)) return 'guide';
  if (/خريطة|map|\.png$/.test(s)) return 'map';
  if (/كتاب|book|chapter|شابتر|ds/.test(s)) return 'book';
  return 'other';
};
const sources = files.map((f, i) => ({
  id: `${sid}-f${String(i + 1).padStart(2, '0')}`,
  name: f.name,
  path: f.path,
  url: f.url,
  kind: kindOf(f.path),
}));

const dir = join(ROOT, 'content', sid);
mkdirSync(join(dir, 'lessons'), { recursive: true });
const file = join(dir, 'subject.json');
if (existsSync(file)) {
  if (!sourcesOnly) { console.error('subject.json exists; pass --sources-only to refresh sources'); process.exit(1); }
  const subj = JSON.parse(readFileSync(file, 'utf8'));
  const known = new Map(subj.sources.map((s) => [s.path, s]));
  for (const s of sources) if (!known.has(s.path)) subj.sources.push({ ...s, id: `${sid}-f${String(subj.sources.length + 1).padStart(2, '0')}` });
  writeFileSync(file, JSON.stringify(subj, null, 2));
  console.log('sources refreshed:', subj.sources.length);
} else {
  writeFileSync(file, JSON.stringify({
    id: sid, title: folder, lang, icon: 'book', color: '#6366f1', description: '', driveFolder: folder,
    sources, units: [], lessons: [], conflicts: [],
  }, null, 2));
  console.log('created', file, 'with', sources.length, 'sources');
}
const idxFile = join(ROOT, 'content', 'index.json');
const idx = existsSync(idxFile) ? JSON.parse(readFileSync(idxFile, 'utf8')) : { subjects: [] };
if (!idx.subjects.includes(sid)) { idx.subjects.push(sid); writeFileSync(idxFile, JSON.stringify(idx, null, 2)); }
