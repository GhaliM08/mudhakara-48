// Gamification & Achievements view: Level, XP progress, Streak heatmap, Badges gallery, XP log.
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { store, today } from '../store.js';
import { BADGES, levelOf } from '../gamify.js';
import { esc } from '../ui.js';

export function renderAchievements(container) {
  const d = store.data;
  const lv = levelOf(d.xp || 0);
  const earned = d.badges || {};
  const isEn = getLang() === 'en';

  // 16-week activity heatmap (112 days)
  const cells = Array.from({ length: 112 }, (_, i) => {
    const dt = new Date(Date.now() - (111 - i) * 86400000);
    const key = today(dt);
    const mins = d.activity?.[key]?.minutes || 0;
    const xp = d.activity?.[key]?.xp || 0;
    const score = mins + xp / 10;
    const l = score === 0 ? 0 : score < 15 ? 1 : score < 35 ? 2 : score < 60 ? 3 : 4;
    return `<i data-l="${l}" title="${key}: ${mins} د · ${xp} XP"></i>`;
  }).join('');

  container.innerHTML = `<div class="stack-lg page-enter">
    <div class="page-head">
      <div>
        <h1>${t('achievements')}</h1>
        <p>تابع مستواك الدراسي وسلسلة أيام المذاكرة وشارات الإنجاز.</p>
      </div>
    </div>

    <div class="grid grid-3">
      <div class="card span-2 level-card">
        <div class="level-badge">${lv.level}</div>
        <div style="flex:1">
          <div class="row between">
            <strong>${t('level')} ${lv.level}</strong>
            <span class="badge primary">${d.xp || 0} XP</span>
          </div>
          <div class="progress" style="margin:10px 0 6px"><i style="width:${lv.pct}%"></i></div>
          <div class="small muted">${lv.current} / ${lv.needed} XP للوصول للمستوى ${lv.level + 1}</div>
        </div>
      </div>

      <div class="card stat">
        <div class="stat-icon tone-warning">${icon('flame')}</div>
        <div>
          <div class="stat-value">${d.streak?.current || 0} ${t('days')}</div>
          <div class="stat-label">${t('streak')} (الأفضل: ${d.streak?.best || 0})</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">${icon('calendar')} سجل النشاط الدراسي (آخر 16 أسبوعاً)</div>
      <div class="heatmap">${cells}</div>
    </div>

    <div>
      <h2 style="margin:0 0 14px;font-size:1.2rem">شارات الإنجاز (${Object.keys(earned).length} / ${BADGES.length})</h2>
      <div class="grid grid-4 reveal">
        ${BADGES.map((b) => {
          const ok = !!earned[b.id];
          return `<div class="badge-tile ${ok ? 'earned' : ''}">
            <div class="medal">${b.icon}</div>
            <h4>${esc(isEn ? b.titleEn : b.titleAr)}</h4>
            <p>${esc(isEn ? b.descEn : b.descAr)}</p>
          </div>`;
        }).join('')}
      </div>
    </div>

    ${(d.xpLog || []).length ? `<div class="card">
      <div class="card-title">${icon('zap')} أحدث نقاط XP</div>
      <div class="list">${d.xpLog.slice(0, 10).map((x) => `<div class="list-item"><div class="grow"><div class="title small">${esc(x.reason || 'نشاط دراسي')}</div><div class="sub">${new Date(x.t).toLocaleString('ar-SA')}</div></div><span class="badge primary">+${x.amount} XP</span></div>`).join('')}</div>
    </div>` : ''}
  </div>`;
}
