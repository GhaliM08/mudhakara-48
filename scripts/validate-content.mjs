#!/usr/bin/env node
// Validates content/ against content/SCHEMA.md. Exit code 1 on errors.
// Usage: node scripts/validate-content.mjs [subjectId] [lessonId]
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'content');
const [onlySubject, onlyLesson] = process.argv.slice(2);
const errors = [];
const warns = [];
const err = (where, msg) => errors.push(`✗ ${where}: ${msg}`);
const warn = (where, msg) => warns.push(`! ${where}: ${msg}`);
const read = (p, where) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { err(where, 'invalid JSON — ' + e.message); return null; } };

const BLOCKS = new Set(['p', 'h', 'list', 'def', 'example', 'code', 'math', 'note', 'table', 'image', 'diagram']);
const NOTES = new Set(['info', 'important', 'exam', 'tip', 'warning', 'missing', 'conflict']);
const DIAGRAMS = new Set(['flow', 'cycle', 'mindmap', 'timeline', 'compare', 'hierarchy', 'cards']);
const QTYPES = new Set(['mcq', 'tf', 'fill', 'match', 'order', 'short']);

const idx = read(join(ROOT, 'index.json'), 'index.json');
if (!idx) process.exit(1);
let totalLessons = 0, totalQuestions = 0, totalChecks = 0;

for (const sid of idx.subjects) {
  if (onlySubject && sid !== onlySubject) continue;
  const sdir = join(ROOT, sid);
  const subj = read(join(sdir, 'subject.json'), `${sid}/subject.json`);
  if (!subj) continue;
  const W = `${sid}/subject.json`;
  for (const k of ['id', 'title', 'lang', 'sources', 'units', 'lessons']) if (subj[k] == null) err(W, `missing "${k}"`);
  if (subj.id !== sid) err(W, `id "${subj.id}" ≠ folder "${sid}"`);
  if (!['ar', 'en'].includes(subj.lang)) err(W, 'lang must be ar|en');
  const srcIds = new Set((subj.sources || []).map((s) => s.id));
  const lessonIds = new Set();
  for (const l of subj.lessons || []) {
    if (lessonIds.has(l.id)) err(W, `duplicate lesson id ${l.id}`);
    lessonIds.add(l.id);
    if (!(subj.units || []).some((u) => u.id === l.unitId && u.lessons.includes(l.id))) err(W, `lesson ${l.id} not listed in its unit ${l.unitId}`);
  }
  for (const u of subj.units || []) for (const lid of u.lessons) if (!lessonIds.has(lid)) err(W, `unit ${u.id} lists unknown lesson ${lid}`);

  const checkSrc = (where, src, required = true) => {
    if (src == null) { if (required) warn(where, 'no src'); return; }
    for (const s of [].concat(src)) {
      if (!s || !s.file) { err(where, 'src without file'); continue; }
      if (!srcIds.has(s.file)) err(where, `src.file "${s.file}" not in subject.sources`);
    }
  };
  for (const c of subj.conflicts || []) checkSrc(`${W} conflicts`, c.sources);

  for (const l of subj.lessons || []) {
    if (onlyLesson && l.id !== onlyLesson) continue;
    const p = join(sdir, 'lessons', `${l.id}.json`);
    if (!existsSync(p)) { if (l.status !== 'pending') err(W, `lesson file missing: lessons/${l.id}.json (mark status "pending" if not written yet)`); continue; }
    const L = read(p, `${sid}/lessons/${l.id}.json`);
    if (!L) continue;
    totalLessons++;
    const LW = `${sid}/${l.id}`;
    if (L.id !== l.id) err(LW, `id "${L.id}" ≠ "${l.id}"`);
    if (!Array.isArray(L.sections) || !L.sections.length) err(LW, 'no sections');

    const checkBlocks = (where, blocks) => {
      if (!Array.isArray(blocks)) { err(where, 'blocks must be an array'); return; }
      blocks.forEach((b, i) => {
        const w = `${where}[${i}]`;
        if (!b || !BLOCKS.has(b.type)) { err(w, `unknown block type "${b && b.type}"`); return; }
        if (['p', 'h', 'math'].includes(b.type) && typeof b.text !== 'string') err(w, 'text required');
        if (b.type === 'list' && !Array.isArray(b.items)) err(w, 'items[] required');
        if (b.type === 'def' && (!b.term || !b.text)) err(w, 'term + text required');
        if (b.type === 'code' && typeof b.code !== 'string') err(w, 'code required');
        if (b.type === 'example' && !b.text && !b.code) err(w, 'example needs text or code');
        if (b.type === 'note' && !NOTES.has(b.variant)) err(w, `note.variant "${b.variant}" invalid`);
        if (b.type === 'table' && (!Array.isArray(b.headers) || !Array.isArray(b.rows))) err(w, 'headers[] + rows[][] required');
        if (b.type === 'table' && Array.isArray(b.rows)) b.rows.forEach((r, ri) => { if (!Array.isArray(r)) err(w, `row ${ri} must be an array`); });
        if (b.type === 'diagram') {
          if (!DIAGRAMS.has(b.kind)) err(w, `diagram.kind "${b.kind}" invalid`);
          if (['flow', 'cycle'].includes(b.kind) && !Array.isArray(b.steps)) err(w, 'steps[] required');
          if (b.kind === 'mindmap' && (!b.center || !Array.isArray(b.branches))) err(w, 'center + branches[] required');
          if (b.kind === 'timeline' && !Array.isArray(b.events)) err(w, 'events[] required');
          if (b.kind === 'compare' && (!Array.isArray(b.columns) || !Array.isArray(b.rows))) err(w, 'columns[] + rows[] required');
          if (b.kind === 'hierarchy' && !b.root) err(w, 'root required');
          if (b.kind === 'cards' && !Array.isArray(b.items)) err(w, 'items[] required');
        }
        if (b.type !== 'h' && !b.authored && !['missing'].includes(b.variant)) checkSrc(w, b.src, ['p', 'def', 'list', 'table', 'code', 'example', 'math'].includes(b.type));
        else if (b.src) checkSrc(w, b.src, false);
      });
    };
    const qids = new Set();
    const checkQuestions = (where, qs) => {
      if (!Array.isArray(qs)) { err(where, 'must be an array'); return; }
      qs.forEach((q, i) => {
        const w = `${where}[${i}]${q && q.id ? ' ' + q.id : ''}`;
        if (!q || !QTYPES.has(q.type)) { err(w, `unknown question type "${q && q.type}"`); return; }
        if (!q.id) err(w, 'id required'); else if (qids.has(q.id)) err(w, 'duplicate question id'); else qids.add(q.id);
        if (!q.explain) warn(w, 'no explain');
        if (q.type === 'mcq') {
          if (!Array.isArray(q.options) || q.options.length < 2) err(w, 'options[] (≥2) required');
          else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) err(w, 'answer must be a valid option index');
          else if (new Set(q.options).size !== q.options.length) err(w, 'duplicate options');
        }
        if (q.type === 'tf' && typeof q.answer !== 'boolean') err(w, 'answer must be boolean');
        if (q.type === 'fill' && (!/_{3,}/.test(q.q || '') || !Array.isArray(q.answers) || !q.answers.length)) err(w, 'q must contain ____ and answers[] required');
        if (q.type === 'match' && (!Array.isArray(q.pairs) || q.pairs.length < 2)) err(w, 'pairs[] (≥2) required');
        if (q.type === 'order' && (!Array.isArray(q.items) || q.items.length < 3)) err(w, 'items[] (≥3) required');
        if (q.type === 'short' && !q.answer) err(w, 'model answer required');
        if (q.type !== 'match' && !q.q) err(w, 'q required');
        checkSrc(w, q.src);
      });
    };
    checkBlocks(`${LW} intro`, L.intro || []);
    (L.sections || []).forEach((s, i) => {
      if (!s.id || !s.title) err(`${LW} section[${i}]`, 'id + title required');
      checkBlocks(`${LW} ${s.id}`, s.blocks);
      if (!s.check || !s.check.length) warn(`${LW} ${s.id}`, 'no "اختبر فهمك" check questions');
      checkQuestions(`${LW} ${s.id}.check`, s.check || []);
      totalChecks += (s.check || []).length;
    });
    checkBlocks(`${LW} summary`, L.summary || []);
    if (!L.summary || !L.summary.length) warn(LW, 'no summary');
    (L.glossary || []).forEach((g, i) => { if (!g.term || !g.def) err(`${LW} glossary[${i}]`, 'term + def required'); checkSrc(`${LW} glossary[${i}]`, g.src); });
    (L.dontForget || []).forEach((g, i) => { if (!g.text) err(`${LW} dontForget[${i}]`, 'text required'); checkSrc(`${LW} dontForget[${i}]`, g.src); });
    if (!L.dontForget || !L.dontForget.length) warn(LW, 'no dontForget');
    checkQuestions(`${LW} questions`, L.questions || []);
    if ((L.questions || []).length < 10) warn(LW, `only ${(L.questions || []).length} quiz questions`);
    totalQuestions += (L.questions || []).length;
    (L.flashcards || []).forEach((f, i) => { if (!f.front || !f.back) err(`${LW} flashcards[${i}]`, 'front + back required'); });
  }
  if (!onlySubject) {
    const files = existsSync(join(sdir, 'lessons')) ? readdirSync(join(sdir, 'lessons')) : [];
    for (const f of files) if (f.endsWith('.json') && !lessonIds.has(f.slice(0, -5))) warn(W, `orphan lesson file ${f}`);
  }
}

console.log(warns.join('\n'));
console.log(errors.join('\n'));
console.log(`\n${totalLessons} lessons · ${totalQuestions} quiz questions · ${totalChecks} check questions · ${warns.length} warnings · ${errors.length} errors`);
process.exit(errors.length ? 1 : 0);
