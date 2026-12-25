// Comprehensive Lesson Reader: TOC, all block types, interactive diagrams, inline Check Your Understanding,
// summary, glossary, Don't Forget, interactive lesson quiz, flashcards, notes, favorite, mark complete.
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { store, today, uid } from '../store.js';
import { getSubjectSync, loadLesson, lessonKey, questionKey } from '../content.js';
import { esc, fmt, highlightCode, renderSrc, toast, confetti, openModal } from '../ui.js';
import { renderMath } from '../math.js';
import { renderDiagram, bindDiagrams } from '../diagrams.js';
import { mountQuiz } from '../quiz.js';
import { awardXP } from '../gamify.js';

function renderBlock(b, subject, showAr, lk) {
  const srcHtml = renderSrc(b.src, subject);
  const arHtml = showAr && b.ar ? `<span class="tr">${fmt(b.ar)}</span>` : '';
  const saveBtn = (text) => `<button type="button" class="icon-btn sm" style="position:absolute;top:6px;inset-inline-end:6px;opacity:.65" title="${t('saveSnippet')}" data-save-snip="${esc(text)}">${icon('bookmark')}</button>`;

  if (b.type === 'p') {
    return `<div class="blk"><p>${fmt(b.text)} ${srcHtml}</p>${arHtml}</div>`;
  }
  if (b.type === 'h') {
    return `<div class="blk"><h3>${fmt(b.text)}</h3>${arHtml}</div>`;
  }
  if (b.type === 'list') {
    const tag = b.ordered ? 'ol' : 'ul';
    const items = (b.items || []).map((it, idx) => `<li>${fmt(it)}${showAr && b.itemsAr?.[idx] ? `<span class="tr">${fmt(b.itemsAr[idx])}</span>` : ''}</li>`).join('');
    return `<div class="blk"><${tag}>${items}</${tag}>${srcHtml}</div>`;
  }
  if (b.type === 'def') {
    return `<div class="blk def-box">${icon('bookOpen')}<div style="flex:1">
      <div class="term">${fmt(b.term)} ${srcHtml}</div>
      <div>${fmt(b.text)}</div>
      ${arHtml}
    </div>${saveBtn(`${b.term}: ${b.text}`)}</div>`;
  }
  if (b.type === 'example') {
    return `<div class="blk example-box">
      <div class="ex-head">${icon('lightbulb')} <span>${esc(b.title || (getLang() === 'en' ? 'Example' : 'مثال'))}</span>
        ${b.authored ? `<span class="badge warning" style="margin-inline-start:auto">${t('authoredExample')}</span>` : ''}
        <span style="margin-inline-start:${b.authored ? '6px' : 'auto'}">${srcHtml}</span>
      </div>
      <div class="ex-body">
        ${b.text ? `<p style="margin-top:0">${fmt(b.text)}</p>` : ''}
        ${b.code ? renderCodeBlock(b.code, b.lang || 'python', b.output) : ''}
        ${arHtml}
      </div>
      ${b.explain ? `<div class="ex-explain"><strong>${getLang() === 'en' ? 'Explanation:' : 'الشرح:'}</strong> ${fmt(b.explain)}${showAr && b.explainAr ? `<span class="tr">${fmt(b.explainAr)}</span>` : ''}</div>` : ''}
    </div>`;
  }
  if (b.type === 'code') {
    return `<div class="blk">${renderCodeBlock(b.code, b.lang || 'python', b.output, b.caption)}<div style="margin-top:4px">${srcHtml}</div></div>`;
  }
  if (b.type === 'math') {
    const lines = String(b.text || '').split('\n').map((l) => {
      const tLine = l.trim();
      if (!tLine) return '';
      // If a line starts with a prose label like "Step 1: ..." or "Note: ...", keep label as text and render math part
      const labeled = tLine.match(/^([A-Za-z][A-Za-z0-9\s\-()\/]{2,32}:)\s+(.+)$/);
      if (labeled && /[=→∫√^²³⁴⁵⁶⁷⁸⁹/]|lim\(/.test(labeled[2])) {
        return `<div class="katex-labeled" dir="ltr"><span class="katex-label">${esc(labeled[1])}</span> ${renderMath(labeled[2], false)}</div>`;
      }
      // If line contains Arabic text or long English prose without math symbols, render via fmt
      if (/[\u0600-\u06FF]/.test(tLine) || (!/[=→∫√^²³⁴⁵⁶⁷⁸⁹]|lim\(|dy\/dx|f'\(/.test(tLine) && tLine.split(' ').length > 6)) {
        return `<div class="katex-prose">${fmt(tLine)}</div>`;
      }
      return renderMath(tLine, true);
    }).join('');
    return `<div class="blk math-box">${lines}${b.caption ? `<span class="cap">${fmt(b.caption)} ${srcHtml}</span>` : srcHtml}</div>`;
  }
  if (b.type === 'note') {
    const v = b.variant || 'info';
    const ic = v === 'exam' ? 'target' : v === 'tip' ? 'sparkles' : v === 'warning' || v === 'conflict' ? 'alert' : v === 'missing' ? 'info' : 'info';
    const defTitle = v === 'exam' ? t('examTip') : v === 'missing' ? t('missingInfo') : v === 'conflict' ? t('conflictInfo') : '';
    return `<div class="blk note ${v}">${icon(ic)}<div style="flex:1">
      ${b.title || defTitle ? `<span class="note-title">${esc(b.title || defTitle)} ${srcHtml}</span>` : ''}
      <div>${fmt(b.text)} ${!(b.title || defTitle) ? srcHtml : ''}</div>
      ${arHtml}
    </div></div>`;
  }
  if (b.type === 'table') {
    const head = (b.headers || []).map((h) => `<th>${fmt(h)}</th>`).join('');
    const rows = (b.rows || []).map((r, ri) => `<tr>${r.map((c, ci) => `<td>${fmt(c)}${showAr && b.rowsAr?.[ri]?.[ci] ? `<span class="tr">${fmt(b.rowsAr[ri][ci])}</span>` : ''}</td>`).join('')}</tr>`).join('');
    return `<div class="blk table-wrap"><table class="tbl">${b.caption ? `<caption>${fmt(b.caption)} ${srcHtml}</caption>` : ''}<thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>${!b.caption && srcHtml ? `<div style="padding:6px 12px">${srcHtml}</div>` : ''}</div>`;
  }
  if (b.type === 'image') {
    return `<figure class="blk figure"><img src="content/${subject.id}/img/${esc(b.file)}" alt="${esc(b.alt || '')}" loading="lazy" />${b.caption ? `<figcaption>${fmt(b.caption)} ${srcHtml}</figcaption>` : ''}</figure>`;
  }
  if (b.type === 'diagram') {
    return `<div class="blk">${renderDiagram(b, showAr)}${srcHtml ? `<div style="margin-top:6px">${srcHtml}</div>` : ''}</div>`;
  }
  return '';
}

function renderCodeBlock(code, lang = 'python', output = null, caption = null) {
  return `<div class="code">
    <div class="code-bar"><span>${esc(lang)}</span><button type="button" class="btn btn-ghost btn-sm" style="height:24px;font-size:.72rem" data-copy-code="${esc(code)}">${t('copyCode')}</button></div>
    <pre><code>${highlightCode(code, lang)}</code></pre>
    ${output ? `<div class="out"><div class="code-bar" style="background:transparent">${t('output')}</div><pre>${esc(output)}</pre></div>` : ''}
    ${caption ? `<div class="code-bar" style="direction:rtl">${fmt(caption)}</div>` : ''}
  </div>`;
}

function ytIdFromUrl(url) {
  const m = String(url || '').match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

function renderVideosSection(videos, showAr) {
  if (!Array.isArray(videos) || !videos.length) return '';
  const isEn = getLang() === 'en';
  const heading = isEn ? 'Video Explanation' : 'شرح الفيديو للدرس';
  const watchYt = isEn ? 'Open on YouTube' : 'فتح في يوتيوب';
  const watchHere = isEn ? 'Watch Here' : 'تشغيل هنا';
  const rows = videos.map((v, idx) => {
    const vid = ytIdFromUrl(v.url);
    return `<div class="video-item">
      <div class="video-row">
        <div class="video-info">
          <div class="video-title">${esc(v.title || `Video ${idx + 1}`)}</div>
          ${v.ar && (showAr || !isEn) ? `<div class="small muted">${esc(v.ar)}</div>` : ''}
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          ${vid ? `<button type="button" class="btn btn-soft btn-sm" data-yt-toggle="${esc(vid)}" data-yt-idx="${idx}">${icon('play')} ${watchHere}</button>` : ''}
          <a class="btn btn-primary btn-sm" href="${esc(v.url)}" target="_blank" rel="noopener">${icon('external')} ${watchYt}</a>
        </div>
      </div>
      ${vid ? `<div class="video-embed" id="yt-embed-${idx}" hidden></div>` : ''}
    </div>`;
  }).join('');
  return `<section class="lesson-section" id="sec-videos"><div class="card video-card">
    <div class="lesson-block-title" style="color:var(--danger)">${icon('play')} ${heading}</div>
    <div class="video-list">${rows}</div>
  </div></section>`;
}

export async function renderLesson(container, subjectId, lessonId, initialTab = 'lesson') {
  const s = getSubjectSync(subjectId);
  if (!s) { container.innerHTML = `<div class="empty">${icon('alert')}<h3>المادة غير موجودة</h3></div>`; return () => {}; }
  const L = await loadLesson(subjectId, lessonId);
  if (!L) {
    container.innerHTML = `<div class="card empty">${icon('book')}<h3>${t('pending')}</h3><a class="btn btn-primary" href="#/subject/${subjectId}">${t('backToSubject')}</a></div>`;
    return () => {};
  }

  const lk = lessonKey(subjectId, lessonId);
  const allL = s.lessons || [];
  const idx = allL.findIndex((x) => x.id === lessonId);
  const prevL = idx > 0 ? allL[idx - 1] : null;
  const nextL = idx >= 0 && idx < allL.length - 1 ? allL[idx + 1] : null;
  const isEnContent = s.lang === 'en' || !!s.bilingual;
  const showAr = isEnContent && !!store.data.settings?.enTranslate;
  let tab = initialTab || 'lesson';
  const cleanups = [];

  // Record last visited
  store.update((d) => {
    d.last = { route: `#/lesson/${subjectId}/${lessonId}`, title: `${s.title} · ${L.title}`, at: Date.now() };
    d.progress[lk] ||= { completed: false, read: [], time: 0 };
    d.progress[lk].opened = Date.now();
  }, 'visit');

  function draw() {
    cleanups.forEach((fn) => fn());
    cleanups.length = 0;

    const prog = store.data.progress[lk] || {};
    const isDone = !!prog.completed;
    const isFav = (store.data.favorites || []).includes(lk);

    let bodyHtml = '';
    if (tab === 'lesson') {
      const toc = [
        ...(L.videos?.length ? [{ id: 'sec-videos', title: getLang() === 'en' ? 'Video Explanation' : 'شرح الفيديو' }] : []),
        ...(L.intro?.length ? [{ id: 'sec-intro', title: t('intro') }] : []),
        ...(L.sections || []).map((sec) => ({ id: sec.id, title: sec.title })),
        ...(L.summary?.length ? [{ id: 'sec-summary', title: t('summary') }] : []),
        ...(L.glossary?.length ? [{ id: 'sec-glossary', title: t('glossary') }] : []),
        ...(L.dontForget?.length ? [{ id: 'sec-dont', title: t('dontForget') }] : []),
      ];

      bodyHtml = `<div class="lesson-layout">
        <article class="lesson-article prose ${isEnContent ? 'en-content' : ''}">
          ${renderVideosSection(L.videos, showAr)}
          ${L.intro?.length ? `<section class="lesson-section" id="sec-intro"><div class="card">
            <div class="lesson-block-title" style="color:var(--primary)">${icon('sparkles')} ${t('intro')}</div>
            ${L.intro.map((b) => renderBlock(b, s, showAr, lk)).join('')}
          </div></section>` : ''}

          ${(L.sections || [])
            .map(
              (sec, si) => `<section class="lesson-section" id="${esc(sec.id)}">
              <div class="card">
                <div class="section-head">
                  <span class="num">${si + 1}</span>
                  <div><h2>${esc(sec.title)}</h2>${showAr && sec.ar ? `<span class="tr">${esc(sec.ar)}</span>` : ''}</div>
                </div>
                ${(sec.blocks || []).map((b) => renderBlock(b, s, showAr, lk)).join('')}
                ${sec.check?.length ? `<div class="check-quiz">
                  <div class="lesson-block-title" style="color:var(--primary)">${icon('question')} ${t('checkUnderstanding')}</div>
                  <p class="small muted" style="margin-top:0">${t('checkSub')}</p>
                  <div data-inline-check="${si}"></div>
                </div>` : ''}
              </div>
            </section>`
            )
            .join('')}

          ${L.summary?.length ? `<section class="lesson-section" id="sec-summary"><div class="card">
            <div class="lesson-block-title" style="color:var(--success)">${icon('layers')} ${t('summary')}</div>
            ${L.summary.map((b) => renderBlock(b, s, showAr, lk)).join('')}
          </div></section>` : ''}

          ${L.glossary?.length ? `<section class="lesson-section" id="sec-glossary"><div class="card">
            <div class="lesson-block-title" style="color:var(--primary)">${icon('bookOpen')} ${t('glossary')}</div>
            <div class="grid grid-2">${L.glossary
              .map(
                (g) => `<div class="glossary-item">
                <div class="term">${fmt(g.term)} ${renderSrc(g.src, s)}</div>
                <div class="small" style="margin-top:4px">${fmt(g.def)}</div>
                ${showAr && g.ar ? `<span class="tr">${fmt(g.ar)}</span>` : ''}
              </div>`
              )
              .join('')}</div>
          </div></section>` : ''}

          ${L.dontForget?.length ? `<section class="lesson-section" id="sec-dont"><div class="card dont-forget">
            <div class="lesson-block-title" style="color:var(--warning)">${icon('pin')} ${t('dontForget')}</div>
            <ul>${L.dontForget.map((d) => `<li>${fmt(d.text)} ${renderSrc(d.src, s)}${showAr && d.ar ? `<span class="tr">${fmt(d.ar)}</span>` : ''}</li>`).join('')}</ul>
          </div></section>` : ''}

          <div class="lesson-bottom-bar">
            <div class="row">
              ${prevL && prevL.status !== 'pending' ? `<a class="btn btn-ghost btn-sm" href="#/lesson/${s.id}/${prevL.id}">${t('prevLesson')}</a>` : `<a class="btn btn-ghost btn-sm" href="#/subject/${s.id}">${t('backToSubject')}</a>`}
            </div>
            <div class="row">
              <button type="button" class="btn ${isDone ? 'btn-success' : 'btn-primary'}" id="btn-complete">${icon('check')} ${isDone ? t('markedComplete') : t('markComplete')}</button>
              ${L.questions?.length ? `<button type="button" class="btn btn-soft" data-switch-tab="quiz">${icon('clipboard')} ${t('quizTab')} (${L.questions.length})</button>` : ''}
              ${nextL && nextL.status !== 'pending' ? `<a class="btn btn-ghost btn-sm" href="#/lesson/${s.id}/${nextL.id}">${t('nextLesson')}</a>` : ''}
            </div>
          </div>
        </article>

        <aside class="lesson-toc card">
          <div class="card-title" style="font-size:.95rem">${icon('list')} ${t('toc')}</div>
          <div class="stack" style="gap:4px">
            ${toc.map((it, i) => `<a class="toc-link" href="#${esc(it.id)}" data-toc="${esc(it.id)}"><span class="n">${i + 1}</span><span>${esc(it.title)}</span></a>`).join('')}
          </div>
        </aside>
      </div>`;
    } else if (tab === 'quiz') {
      bodyHtml = `<div id="lesson-quiz-host"></div>`;
    } else if (tab === 'glossary') {
      bodyHtml = `<div class="grid grid-2 ${isEnContent ? 'en-content' : ''}">${(L.glossary || [])
        .map(
          (g) => `<div class="card">
          <div style="font-weight:700;color:var(--primary);margin-bottom:6px">${fmt(g.term)} ${renderSrc(g.src, s)}</div>
          <div>${fmt(g.def)}</div>
          ${showAr && g.ar ? `<span class="tr">${fmt(g.ar)}</span>` : ''}
        </div>`
        )
        .join('') || `<div class="empty">${t('noResults')}</div>`}</div>`;
    }

    container.innerHTML = `<div class="reading-progress"><i id="read-bar"></i></div>
    <div class="stack page-enter">
      <div class="page-head">
        <div>
          <div class="crumbs"><a href="#/">${t('dashboard')}</a> / <a href="#/subject/${s.id}">${esc(s.title)}</a> / <span>${esc(L.title)}</span></div>
          <h1>${esc(L.title)}</h1>
          ${showAr && L.ar ? `<p style="color:var(--accent)">${esc(L.ar)}</p>` : ''}
        </div>
        <div class="row">
          <button type="button" class="icon-btn ${isFav ? 'on' : ''}" id="btn-fav" title="${isFav ? t('favorited') : t('favorite')}">${icon('star')}</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-note">${icon('note')} ${t('addNote')}</button>
          <a class="btn btn-ghost btn-sm" href="#/review?subject=${s.id}&lesson=${L.id}">${icon('cards')} ${t('cardsTab')}</a>
        </div>
      </div>

      <div class="tabs">
        <button type="button" class="${tab === 'lesson' ? 'on' : ''}" data-tab="lesson">${icon('bookOpen')} ${t('lessonTab')}</button>
        <button type="button" class="${tab === 'quiz' ? 'on' : ''}" data-tab="quiz">${icon('clipboard')} ${t('quizTab')} (${(L.questions || []).length})</button>
        <button type="button" class="${tab === 'glossary' ? 'on' : ''}" data-tab="glossary">${icon('hash')} ${t('glossaryTab')} (${(L.glossary || []).length})</button>
      </div>

      ${bodyHtml}
    </div>`;

    // Bind diagrams & inline checks
    bindDiagrams(container);
    if (tab === 'lesson') {
      (L.sections || []).forEach((sec, si) => {
        if (!sec.check?.length) return;
        const host = container.querySelector(`[data-inline-check="${si}"]`);
        if (host) {
          const qs = sec.check.map((q) => ({ ...q, subjectId: s.id, lessonId: L.id, lessonTitle: L.title, videos: L.videos || [], qKey: questionKey(s.id, L.id, q.id) }));
          cleanups.push(mountQuiz(host, { questions: qs, mode: 'inline', subject: s, showAr, saveAttempt: false }));
        }
      });

      // Inline YouTube player toggle
      container.querySelectorAll('[data-yt-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const vid = btn.dataset.ytToggle;
          const idx = btn.dataset.ytIdx;
          const host = container.querySelector(`#yt-embed-${idx}`);
          if (!host) return;
          if (host.hidden) {
            host.hidden = false;
            host.innerHTML = `<iframe src="https://www.youtube.com/embed/${esc(vid)}?rel=0" title="YouTube video player" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
          } else {
            host.hidden = true;
            host.innerHTML = '';
          }
        });
      });

      // Smooth TOC anchor clicks (without changing hash route)
      container.querySelectorAll('[data-toc]').forEach((a) => {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          const target = document.getElementById(a.dataset.toc);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });

      // Reading progress bar
      const onScroll = () => {
        const bar = document.getElementById('read-bar');
        if (!bar) return;
        const h = document.documentElement.scrollHeight - innerHeight;
        bar.style.width = `${h > 0 ? Math.min(100, Math.round((scrollY / h) * 100)) : 100}%`;
      };
      addEventListener('scroll', onScroll, { passive: true });
      cleanups.push(() => removeEventListener('scroll', onScroll));
    }

    if (tab === 'quiz') {
      const host = container.querySelector('#lesson-quiz-host');
      const qs = (L.questions || []).map((q) => ({ ...q, subjectId: s.id, lessonId: L.id, lessonTitle: L.title, videos: L.videos || [], qKey: questionKey(s.id, L.id, q.id) }));
      cleanups.push(mountQuiz(host, { questions: qs, mode: 'practice', title: L.title, subject: s, showAr, shuffleOptions: true }));
    }

    // Tabs
    container.querySelectorAll('[data-tab], [data-switch-tab]').forEach((b) => {
      b.addEventListener('click', () => { tab = b.dataset.tab || b.dataset.switchTab; draw(); scrollTo({ top: 0, behavior: 'smooth' }); });
    });

    // Copy code & save snippet
    container.querySelectorAll('[data-copy-code]').forEach((b) => {
      b.addEventListener('click', () => { navigator.clipboard?.writeText(b.dataset.copyCode); toast(t('copied'), 'success', 1800); });
    });
    container.querySelectorAll('[data-save-snip]').forEach((b) => {
      b.addEventListener('click', () => {
        store.update((d) => { d.saved = [{ id: uid(), lessonKey: lk, lessonTitle: L.title, subjectTitle: s.title, text: b.dataset.saveSnip, created: Date.now() }, ...(d.saved || [])]; });
        toast(t('savedSnippet'), 'success');
      });
    });

    // Complete lesson
    container.querySelector('#btn-complete')?.addEventListener('click', () => {
      const wasDone = !!store.data.progress[lk]?.completed;
      store.update((d) => {
        d.progress[lk] ||= { completed: false, read: [], time: 0 };
        d.progress[lk].completed = !wasDone;
        if (!wasDone) {
          d.progress[lk].completedAt = Date.now();
          const day = (d.activity[today()] ||= { minutes: 0, xp: 0, lessons: 0, questions: 0, correct: 0 });
          day.lessons = (day.lessons || 0) + 1;
        }
      }, 'progress');
      if (!wasDone) { awardXP(30, `إكمال درس: ${L.title}`); toast('+30 XP', 'xp'); confetti(); }
      draw();
    });

    // Favorite
    container.querySelector('#btn-fav')?.addEventListener('click', () => {
      store.update((d) => {
        const list = d.favorites || [];
        d.favorites = list.includes(lk) ? list.filter((x) => x !== lk) : [lk, ...list];
      });
      draw();
    });

    // Quick lesson note modal
    container.querySelector('#btn-note')?.addEventListener('click', () => {
      openModal({
        title: `${t('addNote')} — ${esc(L.title)}`,
        html: `<div class="stack">
          <div class="field"><label>العنوان</label><input id="mn-title" class="input" value="${esc(L.title)}" /></div>
          <div class="field"><label>الملاحظة</label><textarea id="mn-body" class="textarea" placeholder="اكتب أهم النقاط أو الأسئلة التي تريد تذكرها…"></textarea></div>
        </div>`,
        actions: [
          { label: t('cancel'), cls: 'btn-ghost' },
          {
            label: t('save'),
            cls: 'btn-primary',
            onClick: (m) => {
              const title = m.querySelector('#mn-title').value.trim();
              const body = m.querySelector('#mn-body').value.trim();
              if (!body) return true;
              store.update((d) => {
                d.notes = [{ id: uid(), title: title || L.title, body, lessonKey: lk, created: Date.now(), updated: Date.now() }, ...(d.notes || [])];
              });
              awardXP(5, 'كتابة ملاحظة');
              toast('تم حفظ الملاحظة', 'success');
            },
          },
        ],
      });
    });
  }

  draw();
  return () => cleanups.forEach((fn) => fn());
}
