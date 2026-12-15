// Student Dashboard: progress across subjects, KPIs, interactive charts, tasks, recent exams, needs-review.
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { store, today } from '../store.js';
import { getAllSubjectsSync, getAllLessonsFlat, lessonKey } from '../content.js';
import { esc, renderRing, renderLineChart, renderBarChart, bindChartTooltips, formatMinutes } from '../ui.js';
import { levelOf } from '../gamify.js';

export function renderDashboard(container) {
  const subjects = getAllSubjectsSync();
  const allLessons = getAllLessonsFlat();
  const d = store.data;
  const prog = d.progress || {};

  const completed = allLessons.filter((l) => prog[l.key]?.completed).length;
  const total = allLessons.length;
  const remaining = Math.max(0, total - completed);
  const overallPct = total ? Math.round((completed / total) * 100) : 0;

  const attempts = d.attempts || [];
  const avgScore = attempts.length ? Math.round(attempts.reduce((s, a) => s + (a.pct || 0), 0) / attempts.length) : 0;
  const totalMins = Object.values(d.activity || {}).reduce((s, a) => s + (a.minutes || 0), 0);
  const lv = levelOf(d.xp || 0);

  // Per-subject stats
  const subjStats = subjects.map((s) => {
    const ls = s.lessons || [];
    const done = ls.filter((l) => prog[lessonKey(s.id, l.id)]?.completed).length;
    const pct = ls.length ? Math.round((done / ls.length) * 100) : 0;
    const sAttempts = attempts.filter((a) => a.subjectId === s.id);
    const sAvg = sAttempts.length ? Math.round(sAttempts.reduce((sum, a) => sum + a.pct, 0) / sAttempts.length) : null;
    const wrongs = Object.keys(d.wrong || {}).filter((k) => k.startsWith(`${s.id}/`)).length;
    return { s, done, total: ls.length, pct, sAvg, wrongs };
  });

  // Needs review: lowest accuracy or most wrong questions or lowest completion
  const needsReview = subjStats
    .slice()
    .sort((a, b) => (a.wrongs !== b.wrongs ? b.wrongs - a.wrongs : (a.sAvg ?? 100) - (b.sAvg ?? 100) || a.pct - b.pct))
    .slice(0, 3);

  // Charts
  const scorePoints = attempts
    .slice(0, 12)
    .reverse()
    .map((a, i) => ({ short: `#${i + 1}`, label: a.title, y: a.pct }));

  const last7 = Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(Date.now() - (6 - i) * 86400000);
    const key = today(dt);
    const short = dt.toLocaleDateString('ar-SA', { weekday: 'short' });
    return { short, label: key, y: d.activity?.[key]?.minutes || 0 };
  });

  const upcomingTasks = (d.tasks || []).filter((tk) => !tk.done).slice(0, 5);
  const continueRoute = d.last?.route || (allLessons[0] ? `#/lesson/${allLessons[0].subjectId}/${allLessons[0].id}` : '#/exams');
  const continueLabel = d.last?.title ? `${t('continueStudy')}: ${d.last.title}` : t('startFirst');

  container.innerHTML = `<div class="stack-lg page-enter">
    <div class="hero">
      <div class="row between" style="align-items:center">
        <div>
          <h1>${esc(t('welcome', { name: store.user?.name || 'طالب' }))}</h1>
          <p>${t('welcomeSub')}</p>
          <div class="row" style="margin-top:16px">
            <a class="btn btn-white" href="${esc(continueRoute)}">${icon('play')} ${esc(continueLabel)}</a>
            <a class="btn btn-ghost" href="#/exams">${icon('clipboard')} ${t('exams')}</a>
            <a class="btn btn-ghost" href="#/review">${icon('repeat')} ${t('review')}</a>
          </div>
        </div>
        <div style="text-align:center">
          ${renderRing(overallPct, 96, 8, '#ffffff')}
          <div class="small" style="margin-top:6px;opacity:.9">${t('level')} ${lv.level} · ${d.xp || 0} XP</div>
        </div>
      </div>
    </div>

    <div class="grid grid-4 reveal">
      <div class="card stat">
        <div class="stat-icon tone-success">${icon('check')}</div>
        <div><div class="stat-value">${completed} / ${total}</div><div class="stat-label">${t('completedLessons')}</div></div>
      </div>
      <div class="card stat">
        <div class="stat-icon tone-warning">${icon('book')}</div>
        <div><div class="stat-value">${remaining}</div><div class="stat-label">${t('remainingLessons')}</div></div>
      </div>
      <div class="card stat">
        <div class="stat-icon tone-primary">${icon('target')}</div>
        <div><div class="stat-value">${attempts.length ? avgScore + '%' : '—'}</div><div class="stat-label">${t('avgScore')}</div></div>
      </div>
      <div class="card stat">
        <div class="stat-icon tone-info">${icon('clock')}</div>
        <div><div class="stat-value">${formatMinutes(totalMins)}</div><div class="stat-label">${t('studyTime')}</div></div>
      </div>
    </div>

    <div>
      <div class="row between" style="margin-bottom:14px">
        <h2 style="margin:0;font-size:1.25rem">${t('allSubjects')}</h2>
        <span class="badge primary">${icon('drive')} مراجع Google Drive</span>
      </div>
      <div class="grid grid-2 reveal">
        ${subjStats
          .map(
            ({ s, done, total: st, pct, sAvg }) => `
          <a class="card hover subject-card" href="#/subject/${s.id}" style="color:inherit;text-decoration:none">
            <div class="glow" style="background:${s.color}"></div>
            <div class="row between">
              <div class="row">
                <div class="s-icon" style="background:${s.color}">${icon(s.icon || 'book')}</div>
                <div>
                  <h3>${esc(s.title)}</h3>
                  <div class="meta">
                    <span>${(s.units || []).length} ${t('units')}</span>
                    <span>${done}/${st} ${t('lessons')}</span>
                    ${s.lang === 'en' ? `<span class="badge primary">English + ترجمة</span>` : ''}
                  </div>
                </div>
              </div>
              ${renderRing(pct, 60, 6, s.color)}
            </div>
            <p class="muted small" style="margin:0">${esc(s.description || '')}</p>
            <div class="progress thin"><i style="width:${pct}%;background:${s.color}"></i></div>
            <div class="row between small muted">
              <span>${(s.sources || []).length} ${t('sources')}</span>
              <span>${sAvg !== null ? `${t('avgScore')}: ${sAvg}%` : t('startFirst')}</span>
            </div>
          </a>`
          )
          .join('')}
      </div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <div class="card-title">${icon('chart')} ${t('performanceChart')}</div>
        ${renderLineChart(scorePoints)}
      </div>
      <div class="card">
        <div class="card-title">${icon('bar')} ${t('activityChart')}</div>
        ${renderBarChart(last7)}
      </div>
    </div>

    <div class="grid grid-3">
      <div class="card">
        <div class="card-title">${icon('alert')} ${t('needsReview')}</div>
        <div class="list">
          ${needsReview
            .map(
              ({ s, pct, wrongs }) => `<a class="list-item" href="#/subject/${s.id}">
              <span class="dot" style="background:${s.color}"></span>
              <div class="grow">
                <div class="title">${esc(s.title)}</div>
                <div class="sub">${pct}% مكتمل ${wrongs ? `· ${wrongs} أخطاء للمراجعة` : ''}</div>
              </div>
              ${icon('chevron', 'flip-rtl')}
            </a>`
            )
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-title">${icon('clipboard')} ${t('recentExams')} <a class="small actions" href="#/exams">الكل</a></div>
        ${attempts.length
          ? `<div class="list">${attempts
              .slice(0, 4)
              .map(
                (a) => `<div class="list-item">
                <div class="grow">
                  <div class="title">${esc(a.title)}</div>
                  <div class="sub">${a.correct}/${a.total} · ${new Date(a.at).toLocaleDateString('ar-SA')}</div>
                </div>
                <span class="badge ${a.pct >= 80 ? 'success' : a.pct >= 50 ? 'warning' : 'danger'}">${a.pct}%</span>
              </div>`
              )
              .join('')}</div>`
          : `<div class="empty"><p class="small">لم تُجرِ اختبارات بعد.</p><a class="btn btn-soft btn-sm" href="#/exams">${t('startExam')}</a></div>`}
      </div>

      <div class="card">
        <div class="card-title">${icon('calendar')} ${t('upcomingTasks')} <a class="small actions" href="#/notes">إدارة</a></div>
        ${upcomingTasks.length
          ? `<div class="list">${upcomingTasks
              .map(
                (tk) => `<div class="list-item">
                <div class="grow"><div class="title">${esc(tk.title)}</div>${tk.due ? `<div class="sub">${esc(tk.due)}</div>` : ''}</div>
              </div>`
              )
              .join('')}</div>`
          : `<div class="empty"><p class="small">لا توجد مهام معلّقة.</p><a class="btn btn-soft btn-sm" href="#/notes">${t('addTask')}</a></div>`}
      </div>
    </div>
  </div>`;

  bindChartTooltips(container);
}
