// Subject view: units, lessons, progress, quick actions, Drive sources & conflicts.
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { store } from '../store.js';
import { getSubjectSync, lessonKey } from '../content.js';
import { esc, renderRing, openModal } from '../ui.js';

export function renderSubject(container, subjectId) {
  const s = getSubjectSync(subjectId);
  if (!s) {
    container.innerHTML = `<div class="empty">${icon('alert')}<h3>المادة غير موجودة</h3><a class="btn btn-primary" href="#/">${t('dashboard')}</a></div>`;
    return;
  }

  const prog = store.data.progress || {};
  const favs = new Set(store.data.favorites || []);
  const lessonsMap = new Map((s.lessons || []).map((l) => [l.id, l]));
  const total = (s.lessons || []).length;
  const done = (s.lessons || []).filter((l) => prog[lessonKey(s.id, l.id)]?.completed).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const isEn = s.lang === 'en' || !!s.bilingual;
  const showAr = isEn && !!store.data.settings?.enTranslate;

  const unitsHtml = (s.units || [])
    .map((u, ui) => {
      const uLessons = (u.lessons || []).map((lid) => lessonsMap.get(lid)).filter(Boolean);
      const uDone = uLessons.filter((l) => prog[lessonKey(s.id, l.id)]?.completed).length;
      const uPct = uLessons.length ? Math.round((uDone / uLessons.length) * 100) : 0;
      return `<div class="card">
        <div class="row between" style="margin-bottom:12px">
          <div>
            <div class="small muted">${getLang() === 'en' ? `Unit ${ui + 1}` : `الوحدة ${ui + 1}`}</div>
            <h2 style="margin:2px 0 0;font-size:1.18rem">${esc(u.title)}</h2>
            ${showAr && u.ar ? `<span class="tr">${esc(u.ar)}</span>` : ''}
          </div>
          <div class="row">
            <span class="badge primary">${uDone}/${uLessons.length}</span>
            <a class="btn btn-ghost btn-sm" href="#/exams?subject=${s.id}&unit=${u.id}">${icon('clipboard')} ${getLang() === 'en' ? 'Unit Exam' : 'اختبار الوحدة'}</a>
          </div>
        </div>
        <div class="progress thin" style="margin-bottom:14px"><i style="width:${uPct}%;background:${s.color}"></i></div>
        <div class="list">
          ${uLessons
            .map((l, li) => {
              const lk = lessonKey(s.id, l.id);
              const isDone = !!prog[lk]?.completed;
              const isFav = favs.has(lk);
              const isPending = l.status === 'pending';
              return `<a class="list-item" href="${isPending ? 'javascript:void(0)' : `#/lesson/${s.id}/${l.id}`}" style="${isPending ? 'opacity:.6;cursor:not-allowed' : ''}">
                <span class="check-circle ${isDone ? 'done' : ''}">${icon('check')}</span>
                <div class="grow">
                  <div class="title">${li + 1}. ${esc(l.title)} ${isFav ? '⭐' : ''}</div>
                  ${showAr && l.ar ? `<div class="small" style="color:var(--accent)">${esc(l.ar)}</div>` : ''}
                  <div class="sub">${esc(l.summary || '')}</div>
                </div>
                <div class="row">
                  ${l.minutes ? `<span class="badge">${icon('clock')} ${l.minutes} ${t('minShort')}</span>` : ''}
                  <span class="badge ${isPending ? 'warning' : isDone ? 'success' : 'primary'}">${isPending ? t('pending') : isDone ? t('completed') : t('ready')}</span>
                </div>
              </a>`;
            })
            .join('')}
        </div>
      </div>`;
    })
    .join('');

  container.innerHTML = `<div class="stack-lg page-enter">
    <div class="hero" style="background:linear-gradient(135deg, ${s.color}, color-mix(in srgb, ${s.color} 60%, #06b6d4))">
      <div class="row between" style="align-items:center">
        <div>
          <div class="crumbs" style="color:rgba(255,255,255,.85)"><a href="#/" style="color:inherit">${t('dashboard')}</a> / <span>${esc(s.title)}</span></div>
          <h1>${esc(s.title)}</h1>
          <p>${esc(s.description || '')}</p>
          ${showAr && s.descriptionAr ? `<p style="margin-top:6px;opacity:.9;direction:rtl">${esc(s.descriptionAr)}</p>` : ''}
          <div class="row" style="margin-top:16px">
            <a class="btn btn-white" href="#/exams?subject=${s.id}">${icon('clipboard')} ${t('scopeSubject')}</a>
            <a class="btn btn-ghost" href="#/review?subject=${s.id}">${icon('repeat')} ${t('flashcards')}</a>
            <button type="button" class="btn btn-ghost" id="btn-sources">${icon('drive')} ${t('sources')} (${(s.sources || []).length})</button>
          </div>
        </div>
        ${renderRing(pct, 92, 8, '#ffffff')}
      </div>
    </div>

    ${(s.conflicts || []).length ? `<div class="note conflict">${icon('alert')}<div>
      <span class="note-title">${t('conflicts')}</span>
      <ul style="margin:6px 0 0;padding-inline-start:18px">${s.conflicts.map((c) => `<li>${esc(c.text)}</li>`).join('')}</ul>
    </div></div>` : ''}

    <div class="stack-lg reveal">${unitsHtml || `<div class="card empty">${icon('book')}<h3>${t('pending')}</h3></div>`}</div>
  </div>`;

  container.querySelector('#btn-sources')?.addEventListener('click', () => {
    openModal({
      title: `${t('sources')} — ${esc(s.title)}`,
      wide: true,
      html: `<p class="muted small" style="margin-top:0">${t('sourcesDesc')}</p>
        <div class="list">${(s.sources || [])
          .map(
            (src) => `<a class="list-item" href="${esc(src.url)}" target="_blank" rel="noopener">
            ${icon('file')}
            <div class="grow"><div class="title">${esc(src.name)}</div><div class="sub">${esc(src.path)}</div></div>
            <span class="badge">${esc(src.kind || 'file')}</span>
            <span class="btn btn-soft btn-sm">${icon('external')} ${t('openDrive')}</span>
          </a>`
          )
          .join('')}</div>`,
    });
  });
}
