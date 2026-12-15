#!/usr/bin/env node
// Extracts page-by-page text from every downloaded PDF in sources/ into sources/extracted/<path>.txt
// using pdfjs-dist so every fact, definition, example, and question can be cited with exact page numbers.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'sources');
const OUT = join(SRC, 'extracted');
const manifest = JSON.parse(readFileSync(join(SRC, 'manifest.json'), 'utf8'));
const filter = process.argv[2] || '';

let ok = 0, skipped = 0, failed = 0;

for (const f of manifest.files) {
  if (!f.path.toLowerCase().endsWith('.pdf')) continue;
  if (filter && !f.path.includes(filter)) continue;
  const inFile = join(SRC, f.path);
  const outFile = join(OUT, f.path + '.txt');
  if (!existsSync(inFile)) continue;
  if (existsSync(outFile)) { skipped++; continue; }
  mkdirSync(dirname(outFile), { recursive: true });
  try {
    const data = new Uint8Array(readFileSync(inFile));
    const doc = await pdfjs.getDocument({ data, verbosity: 0, useSystemFonts: true }).promise;
    const chunks = [`# FILE: ${f.name}\n# PATH: ${f.path}\n# PAGES: ${doc.numPages}\n`];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const text = tc.items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').trim();
      chunks.push(`\n=== PAGE ${p} ===\n${text}\n`);
    }
    writeFileSync(outFile, chunks.join(''), 'utf8');
    ok++;
    console.log(`✓ [${doc.numPages}p] ${f.path}`);
  } catch (e) {
    failed++;
    console.error(`✗ ${f.path}: ${e.message}`);
  }
}
console.log(`\nDone: ${ok} extracted, ${skipped} cached, ${failed} failed.`);
