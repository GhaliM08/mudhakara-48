// Smart Review view: SM-2 Spaced Repetition Flashcards, Mistake Review Bank, Saved Snippets, Quick Review Quiz.
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { store, today } from '../store.js';
import { getAllSubjectsSync, getSubjectSync, collectFlashcards, collectQuestions } from '../content.js';
import { esc, fmt, renderSrc, toast } from '../ui.js';
import { gradeCard, previewIntervals } from '../gamify.js';
import { mountQuiz } from '../quiz.js';

export async function renderReview(container, query = {}) {
  const subjects = getAllSubjectsSync();
  let tab = query.tab || 'cards'; // cards | mistakes | saved | quick
  let filterSubj = query.subject || '';
  let filterLesson = query.lesson || '';
  let sessionQueue = null;
  let sessionIdx = 0;
  let flipped = false;
  let stopQuiz = null;

  async function draw() {
    stopQuiz?.();
    const s = filterSubj ? getSubjectSync(filterSubj) : null;

    let bodyHtml = '';

    if (tab === 'cards') {
      const allCards = await collectFlashcards({ subjectId: filterSubj || null, lessonId: filterLesson || null });
      const srs = store.data.srs || {};
      const nowDay = today();
      const due = allCards.filter((c) => !srs[c.id] || srs[c.id].due <= nowDay);
      const mastered = allCards.filter((c) => (srs[c.id]?.ivl || 0) >= 7).length;
      const newCount = allCards.filter((c) => !srs[c.id]).length;

      if (sessionQueue && sessionIdx < sessionQueue.length) {
        const card = sessionQueue[sessionIdx];
        const cardSubj = getSubjectSync(card.subjectId);
        const ivls = previewIntervals(srs[card.id]);
        bodyHtml = `<div class="stack">
          <div class="row between">
            <span class="badge primary">${sessionIdx + 1} / ${sessionQueue.length} · ${esc(card.subjectTitle)}</span>
            <button type="button" class="btn btn-ghost btn-sm" id="fc-exit">${icon('x')} إنهاء الجلسة</button>
          </div>
          <div class="progress thin"><i style="width:${Math.round((sessionIdx / sessionQueue.length) * 100)}%"></i></div>
          <div class="fc-stage">
            <div class="fc ${flipped ? 'flipped' : ''}" id="fc-card" tabindex="0">
              <div class="fc-face fc-front">
                <div>${fmt(card.front)}</div>
                <div class="fc-hint">${t('flipCard')} (Space)</div>
              </div>
              <div class="fc-face fc-back">
                <div>
                  <div>${fmt(card.back)}</div>
                  ${store.data.settings?.enTranslate && card.ar ? `<span class="tr">${fmt(card.ar)}</span>` : ''}
                  ${card.src ? `<div style="margin-top:10px">${renderSrc(card.src, cardSubj)}</div>` : ''}
                </div>
              </div>
            </div>
          </div>
          ${flipped ? `<div class="fc-grade">
            <button type="button" class="btn g-again" data-grade="0"><strong>${t('again')}</strong><small>${ivls.again}</small></button>
            <button type="button" class="btn g-hard" data-grade="2"><strong>${t('hard')}</strong><small>${ivls.hard}</small></button>
            <button type="button" class="btn g-good" data-grade="3"><strong>${t('good')}</strong><small>${ivls.good}</small></button>
            <button type="button" class="btn g-easy" data-grade="5"><strong>${t('easy')}</strong><small>${ivls.easy}</small></button>
          </div>` : `<div style="text-align:center"><button type="button" class="btn btn-soft" id="fc-flip-btn">${icon('rotate')} ${t('flipCard')}</button></div>`}
        </div>`;
      } else {
        sessionQueue = null;
        bodyHtml = `<div class="stack">
          <div class="grid grid-3">
            <div class="card stat"><div class="stat-icon tone-primary">${icon('cards')}</div><div><div class="stat-value">${due.length}</div><div class="stat-label">${t('dueToday')}</div></div></div>
            <div class="card stat"><div class="stat-icon tone-info">${icon('sparkles')}</div><div><div class="stat-value">${newCount}</div><div class="stat-label">${t('newCards')}</div></div></div>
            <div class="card stat"><div class="stat-icon tone-success">${icon('check')}</div><div><div class="stat-value">${mastered}</div><div class="stat-label">${t('mastered')}</div></div></div>
          </div>
          <div class="card empty">
            ${icon('brain')}
            <h3>${due.length ? `لديك ${due.length} بطاقة جاهزة للمراجعة بالتكرار المتباعد` : t('allCaughtUp')}</h3>
            <p class="small">إجمالي البطاقات في النطاق المحدد: ${allCards.length}</p>
            <div class="row" style="justify-content:center;margin-top:14px">
              ${due.length ? `<button type="button" class="btn btn-primary btn-lg" id="fc-start-due">${icon('play')} ${t('startReview')} (${Math.min(20, due.length)})</button>` : ''}
              ${allCards.length ? `<button type="button" class="btn btn-soft" id="fc-start-all">${icon('shuffle')} مراجعة كل البطاقات (${Math.min(25, allCards.length)})</button>` : ''}
            </div>
          </div>
        </div>`;
      }
    } else if (tab === 'mistakes') {
      const wrongKeys = Object.keys(store.data.wrong || {});
      const allQs = await collectQuestions({ subjectId: filterSubj || null, includeChecks: true });
      const wrongQs = allQs.filter((q) => wrongKeys.includes(q.qKey));
      bodyHtml = wrongQs.length
        ? `<div class="stack"><div class="note info">${icon('info')}<div>أجب عن الأسئلة التي أخطأت فيها سابقاً مرتين بشكل صحيح لتُزال تلقائياً من قائمة الأخطاء.</div></div><div id="mistakes-quiz"></div></div>`
        : `<div class="card empty">${icon('award')}<h3>لا توجد أخطاء معلّقة للمراجعة!</h3><p class="small">أنت تسير بشكل ممتاز. أي سؤال تخطئ فيه في الاختبارات سيظهر هنا تلقائياً.</p></div>`;
    } else if (tab === 'saved') {
      const saved = store.data.saved || [];
      bodyHtml = saved.length
        ? `<div class="grid grid-2">${saved
            .map(
              (sv) => `<div class="card stack">
              <div class="row between"><span class="badge primary">${esc(sv.subjectTitle || '')} · ${esc(sv.lessonTitle || '')}</span>
                <button type="button" class="icon-btn sm" data-del-saved="${sv.id}">${icon('trash')}</button>
              </div>
              <div>${fmt(sv.text)}</div>
              <a class="small" href="#/lesson/${sv.lessonKey}">العودة للدرس ←</a>
            </div>`
            )
            .join('')}</div>`
        : `<div class="card empty">${icon('bookmark')}<h3>لا توجد معلومات محفوظة بعد</h3><p class="small">اضغط على أيقونة الحفظ بجانب أي تعريف أو معلومة أثناء دراسة الدروس.</p></div>`;
    } else if (tab === 'quick') {
      bodyHtml = `<div id="quick-quiz"></div>`;
    }

    container.innerHTML = `<div class="stack-lg page-enter">
      <div class="page-head">
        <div>
          <h1>${t('review')}</h1>
          <p>ثبّت المعلومات بنظام التكرار المتباعد (Spaced Repetition)، راجع أخطاءك، واختبر ذاكرتك بسرعة.</p>
        </div>
        <div class="row">
          <select class="select" id="rev-subj" style="width:auto;min-width:190px">
            <option value="">جميع المواد</option>
            ${subjects.map((x) => `<option value="${x.id}" ${x.id === filterSubj ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="tabs">
        <button type="button" class="${tab === 'cards' ? 'on' : ''}" data-rtab="cards">${icon('cards')} ${t('flashcards')}</button>
        <button type="button" class="${tab === 'mistakes' ? 'on' : ''}" data-rtab="mistakes">${icon('alert')} ${t('mistakesBank')} (${Object.keys(store.data.wrong || {}).length})</button>
        <button type="button" class="${tab === 'saved' ? 'on' : ''}" data-rtab="saved">${icon('bookmark')} ${t('savedInfos')} (${(store.data.saved || []).length})</button>
        <button type="button" class="${tab === 'quick' ? 'on' : ''}" data-rtab="quick">${icon('zap')} ${t('quickReview')}</button>
      </div>

      ${bodyHtml}
    </div>`;

    container.querySelector('#rev-subj')?.addEventListener('change', (e) => { filterSubj = e.target.value; filterLesson = ''; sessionQueue = null; draw(); });
    container.querySelectorAll('[data-rtab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.rtab; sessionQueue = null; draw(); }));

    if (tab === 'cards') {
      container.querySelector('#fc-start-due')?.addEventListener('click', async () => {
        const allCards = await collectFlashcards({ subjectId: filterSubj || null, lessonId: filterLesson || null });
        const srs = store.data.srs || {};
        sessionQueue = allCards.filter((c) => !srs[c.id] || srs[c.id].due <= today()).slice(0, 20);
        sessionIdx = 0; flipped = false; draw();
      });
      container.querySelector('#fc-start-all')?.addEventListener('click', async () => {
        const allCards = await collectFlashcards({ subjectId: filterSubj || null, lessonId: filterLesson || null });
        sessionQueue = allCards.sort(() => Math.random() - 0.5).slice(0, 25);
        sessionIdx = 0; flipped = false; draw();
      });
      container.querySelector('#fc-exit')?.addEventListener('click', () => { sessionQueue = null; draw(); });
      const doFlip = () => { flipped = !flipped; draw(); };
      container.querySelector('#fc-card')?.addEventListener('click', doFlip);
      container.querySelector('#fc-flip-btn')?.addEventListener('click', doFlip);
      container.querySelectorAll('[data-grade]').forEach((b) => {
        b.addEventListener('click', () => {
          const card = sessionQueue[sessionIdx];
          const q = Number(b.dataset.grade);
          gradeCard(card.id, q);
          if (q === 0) sessionQueue.push(card); // re-queue again in same session
          sessionIdx++;
          flipped = false;
          if (sessionIdx >= sessionQueue.length) toast('أحسنت! أنهيت جلسة المراجعة 🎉', 'success');
          draw();
        });
      });
    }

    if (tab === 'mistakes') {
      const host = container.querySelector('#mistakes-quiz');
      if (host) {
        const wrongKeys = Object.keys(store.data.wrong || {});
        const allQs = await collectQuestions({ subjectId: filterSubj || null, includeChecks: true });
        const wrongQs = allQs.filter((q) => wrongKeys.includes(q.qKey));
        stopQuiz = mountQuiz(host, { questions: wrongQs, mode: 'practice', title: 'مراجعة الأخطاء', subject: s, showAr: !!store.data.settings?.enTranslate, shuffleOptions: true });
      }
    }

    if (tab === 'saved') {
      container.querySelectorAll('[data-del-saved]').forEach((b) => {
        b.addEventListener('click', () => {
          store.update((d) => { d.saved = (d.saved || []).filter((x) => x.id !== b.dataset.delSaved); });
          draw();
        });
      });
    }

    if (tab === 'quick') {
      const host = container.querySelector('#quick-quiz');
      const pool = await collectQuestions({ subjectId: filterSubj || null, includeChecks: true });
      const sample = pool.sort(() => Math.random() - 0.5).slice(0, 7);
      stopQuiz = mountQuiz(host, { questions: sample, mode: 'practice', title: 'مراجعة سريعة', subject: s, showAr: !!store.data.settings?.enTranslate, shuffleOptions: true, onRetake: () => draw() });
    }
  }

  await draw();
  return () => stopQuiz?.();
}
