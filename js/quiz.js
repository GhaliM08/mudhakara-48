// Interactive Quiz & Exam Engine.
// Supports all 6 types: mcq, tf, fill, match, order, short.
// Two modes:
//   - mode: 'practice' (instant check & feedback per question, supports one-by-one or all-at-once)
//   - mode: 'exam'     (timed optional, flag questions, submit at end -> full report + strengths/weaknesses)
import { icon } from './icons.js';
import { esc, fmt, renderSrc, confetti, toast } from './ui.js';
import { t } from './i18n.js';
import { store, today, uid } from './store.js';
import { awardXP } from './gamify.js';
import { getSubjectSync } from './content.js';

const PAIR_COLORS = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const LETTERS_EN = ['A', 'B', 'C', 'D', 'E', 'F'];

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const normAns = (s) =>
  String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');

function prepareQuestion(raw, doShuffle = false) {
  const q = structuredClone(raw);
  if (q.type === 'mcq' && doShuffle) {
    const tagged = q.options.map((opt, idx) => ({ opt, idx }));
    const sh = shuffle(tagged);
    q._map = sh.map((x) => x.idx);
    q.options = sh.map((x) => x.opt);
    q.answer = sh.findIndex((x) => x.idx === raw.answer);
    if (raw.whyWrong) {
      q.whyWrong = {};
      sh.forEach((x, newIdx) => { if (raw.whyWrong[String(x.idx)]) q.whyWrong[String(newIdx)] = raw.whyWrong[String(x.idx)]; });
    }
  }
  if (q.type === 'match') {
    q._right = shuffle(q.pairs.map((p, idx) => ({ text: p.right, idx })));
  }
  if (q.type === 'order') {
    let sh = shuffle(q.items.map((text, idx) => ({ text, idx })));
    if (sh.every((x, i) => x.idx === i) && sh.length > 1) [sh[0], sh[1]] = [sh[1], sh[0]];
    q._order = sh;
  }
  return q;
}

export function mountQuiz(container, {
  questions,
  mode = 'practice',     // 'practice' | 'exam' | 'inline'
  title = '',
  subject = null,
  showAr = false,
  shuffleQuestions = false,
  shuffleOptions = false,
  timeLimitMin = 0,
  saveAttempt = true,
  onComplete = null,
  onRetake = null,
}) {
  if (!questions || !questions.length) {
    container.innerHTML = `<div class="empty">${icon('question')}<h3>${t('noResults')}</h3></div>`;
    return () => {};
  }

  const prepared = (shuffleQuestions ? shuffle(questions) : questions).map((q) => prepareQuestion(q, shuffleOptions));
  const state = {
    idx: 0,
    viewAll: mode === 'inline',
    answers: new Map(),     // i -> user answer
    checked: new Map(),     // i -> { ok, detail }
    helped: new Set(),      // i -> user clicked "Show Explanation"
    flags: new Set(),
    finished: false,
    startedAt: Date.now(),
    remainingSec: timeLimitMin > 0 ? timeLimitMin * 60 : 0,
    matchSelLeft: null,
    reviewFilter: 'wrong',  // 'wrong' | 'all'
  };

  let timerId = null;
  const stopTimer = () => { if (timerId) { clearInterval(timerId); timerId = null; } };
  if (mode === 'exam' && timeLimitMin > 0) {
    timerId = setInterval(() => {
      state.remainingSec--;
      const el = container.querySelector('[data-timer]');
      if (el) {
        const m = Math.floor(Math.max(0, state.remainingSec) / 60);
        const s = Math.max(0, state.remainingSec) % 60;
        el.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        if (state.remainingSec <= 60) el.closest('.timer')?.classList.add('low');
      }
      if (state.remainingSec <= 0) { stopTimer(); finishAll(); }
    }, 1000);
  }

  const isEn = document.documentElement.lang === 'en' || !!subject?.bilingual;
  const letters = isEn ? LETTERS_EN : LETTERS;

  function grade(i) {
    const q = prepared[i];
    const ans = state.answers.get(i);
    if (q.type === 'mcq') return { ok: ans === q.answer };
    if (q.type === 'tf') return { ok: ans === q.answer };
    if (q.type === 'fill') {
      const a = normAns(ans);
      const ok = (q.answers || []).some((x) => normAns(x) === a);
      return { ok };
    }
    if (q.type === 'match') {
      const pairs = ans || {};
      const ok = q.pairs.every((_, li) => pairs[li] === li);
      return { ok };
    }
    if (q.type === 'order') {
      const cur = ans || q._order.map((x) => x.idx);
      const ok = cur.every((origIdx, pos) => origIdx === pos);
      return { ok };
    }
    if (q.type === 'short') {
      return { ok: ans?.self === true };
    }
    return { ok: false };
  }

  function recordMistake(q, ok) {
    if (!q.qKey) return;
    store.update((d) => {
      const day = (d.activity[today()] ||= { minutes: 0, xp: 0, lessons: 0, questions: 0, correct: 0 });
      day.questions = (day.questions || 0) + 1;
      if (ok) day.correct = (day.correct || 0) + 1;
      if (!ok) {
        const prev = d.wrong[q.qKey] || { count: 0, streak: 0 };
        d.wrong[q.qKey] = { count: prev.count + 1, last: Date.now(), streak: 0 };
      } else if (d.wrong[q.qKey]) {
        d.wrong[q.qKey].streak = (d.wrong[q.qKey].streak || 0) + 1;
        if (d.wrong[q.qKey].streak >= 2) delete d.wrong[q.qKey];
      }
    }, 'answer');
  }

  function checkOne(i) {
    if (state.checked.has(i)) return;
    const res = grade(i);
    state.checked.set(i, res);
    recordMistake(prepared[i], res.ok);
    render();
  }

  function finishAll() {
    stopTimer();
    let correct = 0;
    prepared.forEach((q, i) => {
      if (!state.checked.has(i)) {
        const res = grade(i);
        state.checked.set(i, res);
        recordMistake(q, res.ok);
      }
      if (state.checked.get(i).ok) correct++;
    });
    state.finished = true;
    const total = prepared.length;
    const pct = Math.round((correct / total) * 100);
    const elapsedSec = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));

    if (saveAttempt) {
      const breakdown = {};
      prepared.forEach((q, i) => {
        const k = q.lessonTitle || q.unitTitle || q.subjectTitle || title || 'عام';
        breakdown[k] ||= { total: 0, correct: 0 };
        breakdown[k].total++;
        if (state.checked.get(i).ok) breakdown[k].correct++;
      });
      store.update((d) => {
        d.attempts = [
          {
            id: uid(),
            title: title || subject?.title || 'اختبار',
            mode,
            subjectId: subject?.id || prepared[0]?.subjectId || null,
            correct,
            total,
            pct,
            elapsedSec,
            at: Date.now(),
            breakdown,
          },
          ...(d.attempts || []),
        ].slice(0, 100);
      }, 'attempt');
      const xpGain = Math.max(10, Math.round(correct * 5 + (pct >= 80 ? 15 : 0)));
      awardXP(xpGain, `اختبار (${pct}%)`);
      toast(`+${xpGain} XP`, 'xp');
      if (pct >= 80) confetti();
    }
    onComplete?.({ correct, total, pct, elapsedSec });
    render();
  }

  function renderCorrectAnswerText(q) {
    if (q.type === 'mcq') return fmt(q.options[q.answer]);
    if (q.type === 'tf') return q.answer ? t('trueLabel') : t('falseLabel');
    if (q.type === 'fill') return fmt((q.answers || [])[0] || '');
    if (q.type === 'match') return q.pairs.map((p) => `${fmt(p.left)} ← ${fmt(p.right)}`).join('<br>');
    if (q.type === 'order') return q.items.map((it, idx) => `${idx + 1}. ${fmt(it)}`).join('<br>');
    if (q.type === 'short') return fmt(q.answer);
    return '';
  }

  function renderVideoLinks(q) {
    if (!Array.isArray(q.videos) || !q.videos.length) return '';
    const links = q.videos.slice(0, 3).map((v) =>
      `<a class="btn btn-soft btn-sm" href="${esc(v.url)}" target="_blank" rel="noopener">${icon('play')} ${esc(v.ar || v.title)}</a>`
    ).join('');
    return `<div class="help-videos">
      <div class="small muted" style="font-weight:700;margin-bottom:6px">${icon('play')} شاهد شرح الدرس بالفيديو · Watch Lesson Video:</div>
      <div class="row" style="gap:6px;flex-wrap:wrap">${links}</div>
    </div>`;
  }

  function renderBilingualExplain(q) {
    const enHtml = q.explain ? `<div class="exp-en" dir="ltr"><strong>Explanation (EN):</strong> ${fmt(q.explain)}</div>` : '';
    const arHtml = q.explainAr ? `<div class="exp-ar" dir="rtl"><strong>الشرح (عربي):</strong> ${fmt(q.explainAr)}</div>` : '';
    return enHtml + arHtml;
  }

  function renderQuestionCard(i) {
    const q = prepared[i];
    const subj = subject || getSubjectSync(q.subjectId);
    const ans = state.answers.get(i);
    const chk = state.checked.get(i);
    const locked = !!chk;
    const typeLabel = t('qType' + q.type[0].toUpperCase() + q.type.slice(1));
    const diffLabel = q.difficulty ? t('diff' + q.difficulty) : '';
    const skillLabel = q.skill ? t('skill' + q.skill[0].toUpperCase() + q.skill.slice(1)) : '';
    const originBadge = q.origin === 'exam' ? `<span class="badge danger">${t('fromExam')}</span>` : q.origin === 'quiz' ? `<span class="badge warning">${t('fromQuiz')}</span>` : '';

    let inputHtml = '';
    if (q.type === 'mcq') {
      inputHtml = `<div class="options">${q.options
        .map((opt, oi) => {
          let cls = 'opt';
          if (locked) {
            if (oi === q.answer) cls += ' correct';
            else if (ans === oi) cls += ' wrong';
          } else if (ans === oi) cls += ' sel';
          const origIdx = q._map ? q._map[oi] : oi;
          const optAr = showAr && q.optionsAr?.[origIdx] ? `<span class="opt-ar">${fmt(q.optionsAr[origIdx])}</span>` : '';
          return `<button type="button" class="${cls}" ${locked ? 'disabled' : ''} data-mcq="${i}:${oi}">
            <span class="key">${letters[oi] || oi + 1}</span>
            <span style="flex:1">${fmt(opt)}${optAr}</span>
          </button>`;
        })
        .join('')}</div>`;
    } else if (q.type === 'tf') {
      inputHtml = `<div class="grid grid-2">${[true, false]
        .map((val) => {
          let cls = 'opt';
          if (locked) {
            if (val === q.answer) cls += ' correct';
            else if (ans === val) cls += ' wrong';
          } else if (ans === val) cls += ' sel';
          return `<button type="button" class="${cls}" ${locked ? 'disabled' : ''} data-tf="${i}:${val}">
            <span class="key">${val ? '✓' : '✗'}</span><span>${val ? t('trueLabel') : t('falseLabel')}</span>
          </button>`;
        })
        .join('')}</div>`;
    } else if (q.type === 'fill') {
      inputHtml = `<div class="row">
        <input class="input fill-input" type="text" value="${esc(ans || '')}" placeholder="${esc(t('fillPlaceholder'))}" ${locked ? 'disabled' : ''} data-fill="${i}" />
      </div>`;
    } else if (q.type === 'match') {
      const pairs = ans || {};
      inputHtml = `<p class="small muted" style="margin-top:0">${t('matchHint')}</p>
        <div class="match-grid">
          <div class="match-col">${q.pairs
            .map((p, li) => {
              const pairedR = pairs[li];
              const isSel = state.matchSelLeft === `${i}:${li}`;
              let cls = 'match-item';
              if (locked) cls += pairedR === li ? ' correct' : ' wrong';
              else if (isSel) cls += ' sel';
              else if (pairedR !== undefined) cls += ' paired';
              const badge = pairedR !== undefined ? `<span class="pair-n" style="background:${PAIR_COLORS[li % PAIR_COLORS.length]}">${li + 1}</span>` : '';
              return `<button type="button" class="${cls}" ${locked ? 'disabled' : ''} data-ml="${i}:${li}">${fmt(p.left)}${badge}</button>`;
            })
            .join('')}</div>
          <div class="match-col">${q._right
            .map((r) => {
              const matchedLeft = Object.entries(pairs).find(([, rv]) => rv === r.idx)?.[0];
              let cls = 'match-item';
              if (locked) cls += Number(matchedLeft) === r.idx ? ' correct' : ' wrong';
              else if (matchedLeft !== undefined) cls += ' paired';
              const badge = matchedLeft !== undefined ? `<span class="pair-n" style="background:${PAIR_COLORS[Number(matchedLeft) % PAIR_COLORS.length]}">${Number(matchedLeft) + 1}</span>` : '';
              return `<button type="button" class="${cls}" ${locked ? 'disabled' : ''} data-mr="${i}:${r.idx}">${fmt(r.text)}${badge}</button>`;
            })
            .join('')}</div>
        </div>`;
    } else if (q.type === 'order') {
      const cur = ans || q._order.map((x) => x.idx);
      inputHtml = `<p class="small muted" style="margin-top:0">${t('orderHint')}</p>
        <div class="order-list">${cur
          .map((origIdx, pos) => {
            let cls = 'order-item';
            if (locked) cls += origIdx === pos ? ' correct' : ' wrong';
            return `<div class="${cls}">
              <span class="n">${pos + 1}</span>
              <span class="grow">${fmt(q.items[origIdx])}</span>
              ${!locked ? `<button type="button" class="icon-btn sm" ${pos === 0 ? 'disabled' : ''} data-ord="${i}:${pos}:-1" aria-label="up">▲</button>
              <button type="button" class="icon-btn sm" ${pos === cur.length - 1 ? 'disabled' : ''} data-ord="${i}:${pos}:1" aria-label="down">▼</button>` : ''}
            </div>`;
          })
          .join('')}</div>`;
    } else if (q.type === 'short') {
      const sa = ans || { text: '', revealed: false, self: null };
      inputHtml = `<div class="stack">
        <textarea class="textarea" style="min-height:90px" placeholder="${esc(t('shortPlaceholder'))}" ${locked ? 'disabled' : ''} data-short="${i}">${esc(sa.text || '')}</textarea>
        ${!sa.revealed && !locked ? `<div class="row"><button type="button" class="btn btn-soft" data-reveal="${i}">${icon('eye')} ${t('showModelAnswer')}</button><span class="small muted">Enter لإظهار الإجابة · Shift+Enter لسطر جديد</span></div>` : ''}
        ${sa.revealed || locked ? `<div class="note info">${icon('lightbulb')}<div>
          <span class="note-title">${t('modelAnswer')}</span>
          <div>${fmt(q.answer)}</div>
          ${showAr && q.answerAr ? `<span class="tr">${fmt(q.answerAr)}</span>` : ''}
          ${q.keywords?.length ? `<div class="small muted" style="margin-top:6px">${t('keywords')} ${q.keywords.map((k) => `<span class="badge">${esc(k)}</span>`).join(' ')}</div>` : ''}
          ${!locked ? `<div class="row" style="margin-top:10px">
            <button type="button" class="btn btn-success btn-sm" data-self="${i}:1">${t('selfCorrect')}</button>
            <button type="button" class="btn btn-danger btn-sm" data-self="${i}:0">${t('selfWrong')}</button>
          </div>` : ''}
        </div></div>` : ''}
      </div>`;
    }

    let feedbackHtml = '';
    if (chk) {
      const wrongReason = !chk.ok
        ? (q.type === 'mcq' && q.whyWrong && q.whyWrong[String(ans)]) || (q.type === 'tf' && q.whyWrong) || ''
        : '';
      feedbackHtml = `<div class="feedback ${chk.ok ? 'ok' : 'bad'}">
        <div class="fb-title">${icon(chk.ok ? 'check' : 'x')} ${chk.ok ? t('correct') : t('incorrect')}</div>
        ${!chk.ok ? `<div style="margin-bottom:6px"><strong>${t('correctAnswerIs')}</strong> <div>${renderCorrectAnswerText(q)}</div></div>` : ''}
        ${wrongReason ? `<div style="margin-bottom:6px"><strong>${t('whyWrong')}</strong> ${fmt(wrongReason)}</div>` : ''}
        ${renderBilingualExplain(q)}
        ${renderVideoLinks(q)}
        ${q.src ? `<div style="margin-top:8px">${renderSrc(q.src, subj)}</div>` : ''}
      </div>`;
    }

    const isHelped = state.helped.has(i) && !locked;
    const helpHtml = isHelped ? `<div class="help-box">
      <div class="help-head">${icon('lightbulb')} <span>شرح الحل (عربي + English) · Step-by-Step Solution</span></div>
      <div class="help-ans"><strong>${t('correctAnswerIs')}</strong> <div>${renderCorrectAnswerText(q)}</div></div>
      ${renderBilingualExplain(q)}
      ${renderVideoLinks(q)}
      ${q.src ? `<div style="margin-top:8px">${renderSrc(q.src, subj)}</div>` : ''}
    </div>` : '';

    const canCheck = !locked && mode !== 'exam' && q.type !== 'short' && ans !== undefined && ans !== '';
    const canHelp = !locked && (q.explain || q.explainAr || q.answer !== undefined);
    const isArabicUi = document.documentElement.lang !== 'en';
    const helpLabel = isHelped
      ? (isArabicUi ? 'إخفاء الشرح · Hide Explanation' : 'Hide Explanation · إخفاء الشرح')
      : (isArabicUi ? 'لا أعرف الحل — اعرض الشرح' : "Show Explanation · لا أعرف الحل");

    return `<div class="card q-card ${isEn ? 'en-content' : ''}" data-qcard="${i}">
      <div class="q-meta">
        <span class="badge primary">${i + 1} / ${prepared.length}</span>
        <span class="badge">${typeLabel}</span>
        ${diffLabel ? `<span class="badge">${diffLabel}</span>` : ''}
        ${skillLabel ? `<span class="badge">${skillLabel}</span>` : ''}
        ${originBadge}
        ${mode === 'exam' ? `<button type="button" class="btn btn-ghost btn-sm" style="margin-inline-start:auto;height:28px" data-flag="${i}">${icon('flag')} ${state.flags.has(i) ? '★' : t('flagQuestion')}</button>` : ''}
      </div>
      <div class="q-text">${fmt(q.q || t('matchHint'))}${showAr && q.qAr ? `<span class="tr">${fmt(q.qAr)}</span>` : ''}</div>
      ${inputHtml}
      ${canCheck || canHelp ? `<div class="row" style="margin-top:14px;gap:8px;flex-wrap:wrap">
        ${canCheck ? `<button type="button" class="btn btn-primary btn-sm" data-check="${i}">${icon('check')} ${t('checkAnswer')}</button>` : ''}
        ${canHelp ? `<button type="button" class="btn btn-soft btn-sm" data-help="${i}">${icon('lightbulb')} ${helpLabel}</button>` : ''}
      </div>` : ''}
      ${helpHtml}
      ${feedbackHtml}
    </div>`;
  }

  function renderResults() {
    const total = prepared.length;
    const correct = prepared.filter((_, i) => state.checked.get(i)?.ok).length;
    const pct = Math.round((correct / total) * 100);
    const elapsedSec = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));
    const min = Math.floor(elapsedSec / 60);
    const sec = elapsedSec % 60;
    const msg = pct >= 90 ? (isEn ? 'Outstanding mastery!' : 'أداء ممتاز وإتقان رائع!')
      : pct >= 70 ? (isEn ? 'Very good work!' : 'أداء جيد جداً، استمر!')
      : pct >= 50 ? (isEn ? 'Good effort — review your mistakes below.' : 'بداية جيدة — راجع أخطاءك بالأسفل لتثبيت المعلومات.')
      : (isEn ? 'Needs more review — study the explanations below.' : 'تحتاج مراجعة إضافية للدرس — راجع الشرح والأخطاء بالأسفل.');

    // Breakdown by lesson/unit
    const groups = new Map();
    prepared.forEach((q, i) => {
      const k = q.lessonTitle || q.unitTitle || q.subjectTitle || title || 'عام';
      const g = groups.get(k) || { total: 0, correct: 0 };
      g.total++;
      if (state.checked.get(i)?.ok) g.correct++;
      groups.set(k, g);
    });
    const breakdownHtml = [...groups.entries()]
      .map(([name, g]) => {
        const p = Math.round((g.correct / g.total) * 100);
        const tag = p >= 80 ? `<span class="badge success">${t('strong')}</span>` : p >= 50 ? `<span class="badge warning">${t('medium')}</span>` : `<span class="badge danger">${t('weak')}</span>`;
        return `<div class="bar-row">
          <div class="lbl" title="${esc(name)}">${esc(name)}</div>
          <div class="progress"><i style="width:${p}%"></i></div>
          <div class="val">${p}%</div>
        </div><div class="row between small muted" style="margin-bottom:8px"><span>${g.correct}/${g.total}</span>${tag}</div>`;
      })
      .join('');

    const wrongIndices = prepared.map((_, i) => i).filter((i) => !state.checked.get(i)?.ok);
    const listIndices = state.reviewFilter === 'wrong' ? wrongIndices : prepared.map((_, i) => i);

    return `<div class="quiz-wrap stack-lg">
      <div class="card result-hero">
        <div class="score">${pct}%</div>
        <div class="msg">${msg}</div>
        <div class="row" style="justify-content:center;margin-top:16px;gap:20px">
          <div class="chip">${icon('check')} ${t('score')}: ${correct} / ${total}</div>
          <div class="chip">${icon('clock')} ${t('timeSpent')}: ${min}:${String(sec).padStart(2, '0')}</div>
        </div>
        <div class="row" style="justify-content:center;margin-top:20px">
          <button type="button" class="btn btn-primary" data-retake>${icon('rotate')} ${t('retake')}</button>
        </div>
      </div>

      ${groups.size > 0 ? `<div class="card">
        <div class="card-title">${icon('bar')} ${t('strengthsWeaknesses')}</div>
        ${breakdownHtml}
      </div>` : ''}

      <div class="stack">
        <div class="row between">
          <div class="seg">
            <button type="button" class="${state.reviewFilter === 'wrong' ? 'on' : ''}" data-rf="wrong">${t('reviewMistakes')} (${wrongIndices.length})</button>
            <button type="button" class="${state.reviewFilter === 'all' ? 'on' : ''}" data-rf="all">${t('reviewAll')} (${total})</button>
          </div>
        </div>
        ${listIndices.length ? listIndices.map((i) => `<div class="review-q ${state.checked.get(i)?.ok ? 'ok' : ''}">${renderQuestionCard(i)}</div>`).join('') : `<div class="card empty">${icon('award')}<h3>${t('noMistakes')}</h3></div>`}
      </div>
    </div>`;
  }

  function render() {
    if (state.finished) {
      container.innerHTML = renderResults();
      return;
    }
    const answeredCount = state.answers.size;
    const pct = Math.round(((state.idx + 1) / prepared.length) * 100);
    const m = Math.floor(Math.max(0, state.remainingSec) / 60);
    const s = Math.max(0, state.remainingSec) % 60;

    const header = mode === 'inline'
      ? ''
      : `<div class="quiz-top">
          <div class="progress"><i style="width:${state.viewAll ? Math.round((answeredCount / prepared.length) * 100) : pct}%"></i></div>
          ${mode === 'exam' && timeLimitMin > 0 ? `<div class="timer ${state.remainingSec <= 60 ? 'low' : ''}">${icon('clock')} <span data-timer>${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}</span></div>` : ''}
          ${mode === 'practice' ? `<div class="seg">
            <button type="button" class="${!state.viewAll ? 'on' : ''}" data-mode="one">${t('viewOneMode')}</button>
            <button type="button" class="${state.viewAll ? 'on' : ''}" data-mode="all">${t('viewAllMode')}</button>
          </div>` : ''}
        </div>
        ${!state.viewAll ? `<div class="q-dots">${prepared
          .map((_, i) => {
            const chk = state.checked.get(i);
            let cls = 'q-dot';
            if (i === state.idx) cls += ' cur';
            if (chk) cls += chk.ok ? ' ok' : ' bad';
            else if (state.answers.has(i)) cls += ' answered';
            if (state.flags.has(i)) cls += ' flag';
            return `<button type="button" class="${cls}" data-goto="${i}">${i + 1}</button>`;
          })
          .join('')}</div>` : ''}`;

    const cards = state.viewAll
      ? `<div class="stack">${prepared.map((_, i) => renderQuestionCard(i)).join('')}</div>`
      : renderQuestionCard(state.idx);

    const footer = mode === 'inline'
      ? ''
      : `<div class="quiz-nav">
          <div>${!state.viewAll && state.idx > 0 ? `<button type="button" class="btn btn-ghost" data-prev>${t('prevQuestion')}</button>` : ''}</div>
          <div class="row">
            ${!state.viewAll && state.idx < prepared.length - 1 ? `<button type="button" class="btn btn-soft" data-next>${t('nextQuestion')}</button>` : ''}
            <button type="button" class="btn btn-primary" data-finish>${icon('check')} ${mode === 'exam' ? t('submitExam') : t('finishQuiz')}</button>
          </div>
        </div>`;

    container.innerHTML = `<div class="${mode === 'inline' ? 'stack' : 'quiz-wrap'}">${header}${cards}${footer}</div>`;
  }

  // Event delegation
  container.addEventListener('click', (e) => {
    const mcq = e.target.closest('[data-mcq]');
    if (mcq) {
      const [i, oi] = mcq.dataset.mcq.split(':').map(Number);
      state.answers.set(i, oi);
      if (mode !== 'exam') checkOne(i); else render();
      return;
    }
    const tf = e.target.closest('[data-tf]');
    if (tf) {
      const [i, val] = tf.dataset.tf.split(':');
      state.answers.set(Number(i), val === 'true');
      if (mode !== 'exam') checkOne(Number(i)); else render();
      return;
    }
    const ml = e.target.closest('[data-ml]');
    if (ml) {
      state.matchSelLeft = state.matchSelLeft === ml.dataset.ml ? null : ml.dataset.ml;
      render();
      return;
    }
    const mr = e.target.closest('[data-mr]');
    if (mr && state.matchSelLeft) {
      const [liQ, li] = state.matchSelLeft.split(':').map(Number);
      const [riQ, ri] = mr.dataset.mr.split(':').map(Number);
      if (liQ === riQ) {
        const pairs = { ...(state.answers.get(liQ) || {}) };
        for (const k of Object.keys(pairs)) if (pairs[k] === ri) delete pairs[k];
        pairs[li] = ri;
        state.answers.set(liQ, pairs);
        state.matchSelLeft = null;
        render();
      }
      return;
    }
    const ord = e.target.closest('[data-ord]');
    if (ord) {
      const [i, pos, dir] = ord.dataset.ord.split(':').map(Number);
      const cur = (state.answers.get(i) || prepared[i]._order.map((x) => x.idx)).slice();
      const target = pos + dir;
      if (target >= 0 && target < cur.length) {
        [cur[pos], cur[target]] = [cur[target], cur[pos]];
        state.answers.set(i, cur);
        render();
      }
      return;
    }
    const rev = e.target.closest('[data-reveal]');
    if (rev) {
      const i = Number(rev.dataset.reveal);
      const cur = state.answers.get(i) || { text: '' };
      state.answers.set(i, { ...cur, revealed: true });
      render();
      return;
    }
    const selfBtn = e.target.closest('[data-self]');
    if (selfBtn) {
      const [i, ok] = selfBtn.dataset.self.split(':').map(Number);
      const cur = state.answers.get(i) || { text: '', revealed: true };
      state.answers.set(i, { ...cur, revealed: true, self: ok === 1 });
      checkOne(i);
      return;
    }
    const chk = e.target.closest('[data-check]');
    if (chk) { checkOne(Number(chk.dataset.check)); return; }
    const helpBtn = e.target.closest('[data-help]');
    if (helpBtn) {
      const i = Number(helpBtn.dataset.help);
      state.helped.has(i) ? state.helped.delete(i) : state.helped.add(i);
      render();
      return;
    }
    const fl = e.target.closest('[data-flag]');
    if (fl) {
      const i = Number(fl.dataset.flag);
      state.flags.has(i) ? state.flags.delete(i) : state.flags.add(i);
      render();
      return;
    }
    const gt = e.target.closest('[data-goto]');
    if (gt) { state.idx = Number(gt.dataset.goto); render(); return; }
    if (e.target.closest('[data-prev]')) { state.idx = Math.max(0, state.idx - 1); render(); return; }
    if (e.target.closest('[data-next]')) { state.idx = Math.min(prepared.length - 1, state.idx + 1); render(); return; }
    if (e.target.closest('[data-finish]')) { finishAll(); return; }
    const md = e.target.closest('[data-mode]');
    if (md) { state.viewAll = md.dataset.mode === 'all'; render(); return; }
    const rf = e.target.closest('[data-rf]');
    if (rf) { state.reviewFilter = rf.dataset.rf; render(); return; }
    if (e.target.closest('[data-retake]')) {
      if (onRetake) onRetake();
      else mountQuiz(container, { questions, mode, title, subject, showAr, shuffleQuestions, shuffleOptions, timeLimitMin, saveAttempt, onComplete, onRetake });
    }
  });

  container.addEventListener('input', (e) => {
    const fill = e.target.closest('[data-fill]');
    if (fill) {
      const i = Number(fill.dataset.fill);
      state.answers.set(i, fill.value);
      // Enable check button without full re-render (preserve caret)
      const card = fill.closest('[data-qcard]');
      if (card && mode !== 'exam' && !card.querySelector('[data-check]') && fill.value.trim()) {
        const div = document.createElement('div');
        div.style.marginTop = '14px';
        div.innerHTML = `<button type="button" class="btn btn-primary btn-sm" data-check="${i}">${icon('check')} ${t('checkAnswer')}</button>`;
        card.appendChild(div);
      }
      return;
    }
    const sh = e.target.closest('[data-short]');
    if (sh) {
      const i = Number(sh.dataset.short);
      const cur = state.answers.get(i) || {};
      state.answers.set(i, { ...cur, text: sh.value });
    }
  });

  // Press Enter to submit fill-in-the-blank or reveal short-answer model answer
  container.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const fill = e.target.closest('[data-fill]');
    if (fill) {
      e.preventDefault();
      const i = Number(fill.dataset.fill);
      state.answers.set(i, fill.value);
      if (mode !== 'exam') checkOne(i);
      else if (state.idx < prepared.length - 1) { state.idx++; render(); }
      return;
    }
    const sh = e.target.closest('[data-short]');
    if (sh && !e.shiftKey) {
      e.preventDefault();
      const i = Number(sh.dataset.short);
      const cur = state.answers.get(i) || { text: sh.value };
      state.answers.set(i, { ...cur, text: sh.value, revealed: true });
      render();
    }
  });

  render();
  return stopTimer;
}
