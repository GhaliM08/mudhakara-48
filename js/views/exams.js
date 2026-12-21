// Comprehensive Exams view: Subject, Unit, Multi-Lesson, Final Simulation, Difficulty, Count, Timer, Shuffle, History.
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { store } from '../store.js';
import { getAllSubjectsSync, getSubjectSync, collectQuestions } from '../content.js';
import { esc } from '../ui.js';
import { mountQuiz } from '../quiz.js';

export async function renderExams(container, query = {}) {
  const subjects = getAllSubjectsSync();
  const cfg = {
    subjectId: query.subject || subjects[0]?.id || '',
    scope: query.unit ? 'unit' : 'subject', // subject | unit | lessons | final
    unitId: query.unit || '',
    lessonIds: [],
    difficulty: 0, // 0 all, 1, 2, 3
    count: 20,
    minutes: 30,
    shuffle: true,
  };

  let stopQuiz = null;
  let running = false;

  async function renderBuilder() {
    running = false;
    stopQuiz?.();
    const s = getSubjectSync(cfg.subjectId) || subjects[0];
    if (s && !cfg.unitId && s.units?.length) cfg.unitId = s.units[0].id;
    const pool = s
      ? await collectQuestions({
          subjectId: s.id,
          unitId: cfg.scope === 'unit' ? cfg.unitId : null,
          lessonIds: cfg.scope === 'lessons' ? cfg.lessonIds : null,
          difficulty: cfg.difficulty || null,
          includeChecks: true,
        })
      : [];

    const maxCount = Math.max(1, pool.length);
    if (cfg.count > maxCount) cfg.count = Math.min(20, maxCount);

    const history = (store.data.attempts || []).slice(0, 12);

    container.innerHTML = `<div class="stack-lg page-enter">
      <div class="page-head">
        <div>
          <h1>${t('exams')}</h1>
          <p>أنشئ اختباراً شاملاً أو محاكياً للاختبار الفعلي — جميع الأسئلة مستمدة حصراً من مراجع Google Drive.</p>
        </div>
      </div>

      <div class="grid grid-3">
        <div class="card span-2 stack">
          <div class="card-title">${icon('clipboard')} ${t('examBuilder')}</div>

          <div class="field">
            <label>${t('selectSubject')}</label>
            <select class="select" id="ex-subj">
              ${subjects.map((x) => `<option value="${x.id}" ${x.id === s?.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <label>${t('examScope')}</label>
            <div class="seg">
              ${[
                ['subject', t('scopeSubject')],
                ['unit', t('scopeUnit')],
                ['lessons', t('scopeLessons')],
                ['final', t('scopeFinal')],
              ]
                .map(([k, lbl]) => `<button type="button" class="${cfg.scope === k ? 'on' : ''}" data-scope="${k}">${lbl}</button>`)
                .join('')}
            </div>
          </div>

          ${cfg.scope === 'unit' && s ? `<div class="field">
            <label>${t('selectUnit')}</label>
            <select class="select" id="ex-unit">
              ${(s.units || []).map((u) => `<option value="${u.id}" ${u.id === cfg.unitId ? 'selected' : ''}>${esc(u.title)}</option>`).join('')}
            </select>
          </div>` : ''}

          ${cfg.scope === 'lessons' && s ? `<div class="field">
            <label>${t('selectLessons')}</label>
            <div class="grid grid-2">${(s.lessons || [])
              .filter((l) => l.status !== 'pending')
              .map(
                (l) => `<label class="list-item clickable" style="padding:8px 12px">
                <input type="checkbox" value="${l.id}" ${cfg.lessonIds.includes(l.id) ? 'checked' : ''} data-ex-lesson />
                <span class="small">${esc(l.title)}</span>
              </label>`
              )
              .join('')}</div>
          </div>` : ''}

          <div class="grid grid-3">
            <div class="field">
              <label>${t('difficulty')}</label>
              <select class="select" id="ex-diff">
                <option value="0" ${cfg.difficulty === 0 ? 'selected' : ''}>${t('diffAll')}</option>
                <option value="1" ${cfg.difficulty === 1 ? 'selected' : ''}>${t('diff1')}</option>
                <option value="2" ${cfg.difficulty === 2 ? 'selected' : ''}>${t('diff2')}</option>
                <option value="3" ${cfg.difficulty === 3 ? 'selected' : ''}>${t('diff3')}</option>
              </select>
            </div>
            <div class="field">
              <label>${t('questionCount')} (1–${pool.length})</label>
              <input class="input" id="ex-count" type="number" min="1" max="${maxCount}" value="${cfg.scope === 'final' ? Math.min(40, maxCount) : cfg.count}" />
            </div>
            <div class="field">
              <label>${t('timeLimit')}</label>
              <select class="select" id="ex-time">
                <option value="0" ${cfg.minutes === 0 ? 'selected' : ''}>${t('noTimer')}</option>
                <option value="10" ${cfg.minutes === 10 ? 'selected' : ''}>10 ${t('minutes')}</option>
                <option value="20" ${cfg.minutes === 20 ? 'selected' : ''}>20 ${t('minutes')}</option>
                <option value="30" ${cfg.minutes === 30 ? 'selected' : ''}>30 ${t('minutes')}</option>
                <option value="60" ${cfg.minutes === 60 ? 'selected' : ''}>60 ${t('minutes')}</option>
              </select>
            </div>
          </div>

          <label class="row" style="cursor:pointer">
            <span class="switch"><input type="checkbox" id="ex-shuffle" ${cfg.shuffle ? 'checked' : ''} /><span></span></span>
            <span>${t('shuffleOpt')}</span>
          </label>

          <div class="row between" style="padding-top:10px;border-top:1px solid var(--border)">
            <span class="badge primary">${t('availableQs')}: ${pool.length}</span>
            <button type="button" class="btn btn-primary btn-lg" id="ex-start" ${pool.length === 0 ? 'disabled' : ''}>${icon('play')} ${t('startExam')}</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title">${icon('clock')} ${t('examHistory')}</div>
          ${history.length
            ? `<div class="list">${history
                .map(
                  (a) => `<div class="list-item">
                  <div class="grow">
                    <div class="title small">${esc(a.title)}</div>
                    <div class="sub">${a.correct}/${a.total} · ${new Date(a.at).toLocaleDateString('ar-SA')}</div>
                  </div>
                  <span class="badge ${a.pct >= 80 ? 'success' : a.pct >= 50 ? 'warning' : 'danger'}">${a.pct}%</span>
                </div>`
                )
                .join('')}</div>`
            : `<div class="empty">${icon('clipboard')}<p class="small">لا توجد محاولات سابقة بعد.</p></div>`}
        </div>
      </div>
    </div>`;

    container.querySelector('#ex-subj')?.addEventListener('change', (e) => { cfg.subjectId = e.target.value; cfg.unitId = ''; cfg.lessonIds = []; renderBuilder(); });
    container.querySelectorAll('[data-scope]').forEach((b) => b.addEventListener('click', () => {
      cfg.scope = b.dataset.scope;
      if (cfg.scope === 'final') { cfg.minutes = 60; cfg.shuffle = true; }
      renderBuilder();
    }));
    container.querySelector('#ex-unit')?.addEventListener('change', (e) => { cfg.unitId = e.target.value; renderBuilder(); });
    container.querySelectorAll('[data-ex-lesson]').forEach((cb) => cb.addEventListener('change', () => {
      cfg.lessonIds = [...container.querySelectorAll('[data-ex-lesson]:checked')].map((x) => x.value);
      renderBuilder();
    }));
    container.querySelector('#ex-diff')?.addEventListener('change', (e) => { cfg.difficulty = Number(e.target.value); renderBuilder(); });
    container.querySelector('#ex-count')?.addEventListener('change', (e) => { cfg.count = Math.max(1, Math.min(maxCount, Number(e.target.value) || 10)); });
    container.querySelector('#ex-time')?.addEventListener('change', (e) => { cfg.minutes = Number(e.target.value); });
    container.querySelector('#ex-shuffle')?.addEventListener('change', (e) => { cfg.shuffle = e.target.checked; });

    container.querySelector('#ex-start')?.addEventListener('click', () => {
      const count = Math.max(1, Math.min(pool.length, Number(container.querySelector('#ex-count').value) || 20));
      const picked = (cfg.shuffle ? pool.slice().sort(() => Math.random() - 0.5) : pool).slice(0, count);
      const examTitle = cfg.scope === 'final' ? `اختبار نهائي — ${s.title}` : cfg.scope === 'unit' ? `اختبار وحدة — ${s.title}` : `اختبار شامل — ${s.title}`;
      running = true;
      container.innerHTML = `<div class="stack page-enter">
        <div class="row between">
          <h1 style="margin:0;font-size:1.35rem">${esc(examTitle)}</h1>
          <button type="button" class="btn btn-ghost btn-sm" id="ex-back">${icon('x')} إنهاء والعودة</button>
        </div>
        <div id="ex-host"></div>
      </div>`;
      container.querySelector('#ex-back').addEventListener('click', () => renderBuilder());
      stopQuiz = mountQuiz(container.querySelector('#ex-host'), {
        questions: picked,
        mode: 'exam',
        title: examTitle,
        subject: s,
        showAr: (s.lang === 'en' || !!s.bilingual) && !!store.data.settings?.enTranslate,
        shuffleQuestions: cfg.shuffle,
        shuffleOptions: cfg.shuffle,
        timeLimitMin: cfg.minutes,
        onRetake: () => renderBuilder(),
      });
    });
  }

  await renderBuilder();
  return () => { if (running) stopQuiz?.(); };
}
