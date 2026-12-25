// Content loader & indexer. Reads static JSON files from content/ derived strictly from Google Drive.
const cache = {
  index: null,
  subjects: new Map(),
  lessons: new Map(),
  allLoaded: false,
};

async function fetchJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Failed to load ${url} (${res.status})`);
  return res.json();
}

export const lessonKey = (sid, lid) => `${sid}/${lid}`;
export const questionKey = (sid, lid, qid) => `${sid}/${lid}#${qid}`;

export async function loadSubjects() {
  if (cache.index) return cache.index.map((id) => cache.subjects.get(id)).filter(Boolean);
  const idx = await fetchJSON('content/index.json');
  cache.index = idx.subjects || [];
  await Promise.all(
    cache.index.map(async (id) => {
      try {
        const s = await fetchJSON(`content/${id}/subject.json`);
        cache.subjects.set(id, s);
      } catch (e) {
        console.warn('Could not load subject', id, e);
      }
    })
  );
  return cache.index.map((id) => cache.subjects.get(id)).filter(Boolean);
}

export function getSubjectSync(sid) {
  return cache.subjects.get(sid) || null;
}

export function getAllSubjectsSync() {
  if (!cache.index) return [];
  return cache.index.map((id) => cache.subjects.get(id)).filter(Boolean);
}

export async function loadLesson(sid, lid) {
  const key = lessonKey(sid, lid);
  if (cache.lessons.has(key)) return cache.lessons.get(key);
  try {
    const data = await fetchJSON(`content/${sid}/lessons/${lid}.json`);
    cache.lessons.set(key, data);
    return data;
  } catch (e) {
    console.warn('Lesson not ready:', key);
    return null;
  }
}

export async function loadAllLessons(sidFilter = null) {
  const subjects = await loadSubjects();
  const targets = sidFilter ? subjects.filter((s) => s.id === sidFilter) : subjects;
  const jobs = [];
  for (const s of targets) {
    for (const l of s.lessons || []) {
      if (l.status !== 'pending') jobs.push(loadLesson(s.id, l.id));
    }
  }
  await Promise.all(jobs);
  if (!sidFilter) cache.allLoaded = true;
  return cache.lessons;
}

export function getLessonMeta(sid, lid) {
  const s = getSubjectSync(sid);
  if (!s) return null;
  return (s.lessons || []).find((l) => l.id === lid) || null;
}

export function getSourceInfo(subject, fileId) {
  if (!subject || !fileId) return null;
  return (subject.sources || []).find((s) => s.id === fileId) || null;
}

export function getAllLessonsFlat() {
  const out = [];
  for (const s of getAllSubjectsSync()) {
    for (const l of s.lessons || []) {
      const u = (s.units || []).find((x) => x.id === l.unitId);
      out.push({ ...l, subjectId: s.id, subjectTitle: s.title, subjectColor: s.color, subjectLang: s.lang, unitTitle: u?.title || '', key: lessonKey(s.id, l.id) });
    }
  }
  return out;
}

/** Collect questions across loaded lessons with optional filters. */
export async function collectQuestions({ subjectId = null, unitId = null, lessonIds = null, difficulty = null, includeChecks = false } = {}) {
  await loadAllLessons(subjectId);
  const subjects = subjectId ? [getSubjectSync(subjectId)].filter(Boolean) : getAllSubjectsSync();
  const list = [];
  for (const s of subjects) {
    for (const lmeta of s.lessons || []) {
      if (unitId && lmeta.unitId !== unitId) continue;
      if (lessonIds && lessonIds.length && !lessonIds.includes(lmeta.id)) continue;
      const L = cache.lessons.get(lessonKey(s.id, lmeta.id));
      if (!L) continue;
      const u = (s.units || []).find((x) => x.id === lmeta.unitId);
      const pushQ = (q) => {
        if (difficulty && q.difficulty !== difficulty) return;
        list.push({
          ...q,
          subjectId: s.id,
          subjectTitle: s.title,
          unitId: lmeta.unitId,
          unitTitle: u?.title || '',
          lessonId: lmeta.id,
          lessonTitle: lmeta.title,
          videos: L.videos || [],
          qKey: questionKey(s.id, lmeta.id, q.id),
        });
      };
      (L.questions || []).forEach(pushQ);
      if (includeChecks) (L.sections || []).forEach((sec) => (sec.check || []).forEach(pushQ));
    }
  }
  return list;
}

/** Collect flashcards (glossary + explicit flashcards) across loaded lessons. */
export async function collectFlashcards({ subjectId = null, unitId = null, lessonId = null } = {}) {
  await loadAllLessons(subjectId);
  const subjects = subjectId ? [getSubjectSync(subjectId)].filter(Boolean) : getAllSubjectsSync();
  const cards = [];
  for (const s of subjects) {
    for (const lmeta of s.lessons || []) {
      if (unitId && lmeta.unitId !== unitId) continue;
      if (lessonId && lmeta.id !== lessonId) continue;
      const L = cache.lessons.get(lessonKey(s.id, lmeta.id));
      if (!L) continue;
      (L.glossary || []).forEach((g, idx) => {
        cards.push({
          id: `${s.id}/${lmeta.id}:g${idx}`,
          front: g.term,
          back: g.def,
          ar: g.ar || '',
          src: g.src,
          kind: 'glossary',
          subjectId: s.id,
          subjectTitle: s.title,
          unitId: lmeta.unitId,
          lessonId: lmeta.id,
          lessonTitle: lmeta.title,
        });
      });
      (L.flashcards || []).forEach((f, idx) => {
        cards.push({
          id: `${s.id}/${lmeta.id}:f${idx}`,
          front: f.front,
          back: f.back,
          ar: f.ar || '',
          src: f.src,
          kind: 'card',
          subjectId: s.id,
          subjectTitle: s.title,
          unitId: lmeta.unitId,
          lessonId: lmeta.id,
          lessonTitle: lmeta.title,
        });
      });
    }
  }
  return cards;
}

function normSearch(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '');
}

/** Full-text search across subjects, units, lessons, glossary, questions, and user notes. */
export async function searchContent(query, notes = []) {
  const q = normSearch(query.trim());
  if (!q) return [];
  await loadAllLessons();
  const results = [];
  const push = (item) => { if (results.length < 120) results.push(item); };

  for (const s of getAllSubjectsSync()) {
    if (normSearch(s.title + ' ' + (s.description || '')).includes(q)) {
      push({ kind: 'subject', title: s.title, snippet: s.description || '', route: `#/subject/${s.id}`, subjectId: s.id, color: s.color });
    }
    for (const u of s.units || []) {
      if (normSearch(u.title).includes(q)) {
        push({ kind: 'unit', title: u.title, snippet: s.title, route: `#/subject/${s.id}`, subjectId: s.id, color: s.color });
      }
    }
    for (const l of s.lessons || []) {
      const L = cache.lessons.get(lessonKey(s.id, l.id));
      if (normSearch(l.title + ' ' + (l.summary || '')).includes(q)) {
        push({ kind: 'lesson', title: l.title, snippet: `${s.title} · ${l.summary || ''}`, route: `#/lesson/${s.id}/${l.id}`, subjectId: s.id, color: s.color });
      }
      if (!L) continue;
      for (const g of L.glossary || []) {
        if (normSearch(g.term + ' ' + g.def + ' ' + (g.ar || '')).includes(q)) {
          push({ kind: 'glossary', title: g.term, snippet: g.def, route: `#/lesson/${s.id}/${l.id}?tab=glossary`, subjectId: s.id, color: s.color });
        }
      }
      for (const sec of L.sections || []) {
        if (normSearch(sec.title).includes(q)) {
          push({ kind: 'section', title: sec.title, snippet: `${s.title} · ${l.title}`, route: `#/lesson/${s.id}/${l.id}#${sec.id}`, subjectId: s.id, color: s.color });
        }
      }
      for (const qu of L.questions || []) {
        const text = (qu.q || '') + ' ' + (qu.explain || '');
        if (normSearch(text).includes(q)) {
          push({ kind: 'question', title: qu.q || l.title, snippet: `${s.title} · ${l.title}`, route: `#/lesson/${s.id}/${l.id}?tab=quiz`, subjectId: s.id, color: s.color });
        }
      }
    }
  }
  for (const n of notes || []) {
    if (normSearch((n.title || '') + ' ' + (n.body || '')).includes(q)) {
      push({ kind: 'note', title: n.title || 'ملاحظة', snippet: (n.body || '').slice(0, 120), route: '#/notes' });
    }
  }
  return results;
}
