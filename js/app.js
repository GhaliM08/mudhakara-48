// Application entry point: auth gate, persistent RTL/LTR shell, hash router, instant search, study timer.
import { icon } from './icons.js';
import { t, setLang, getLang } from './i18n.js';
import { auth } from './auth.js';
import { store } from './store.js';
import { loadSubjects, getAllSubjectsSync, getSubjectSync, searchContent, lessonKey } from './content.js';
import { esc, toast, confetti } from './ui.js';
import { onBadgeEarned, startStudyTimer } from './gamify.js';
import { renderAuth } from './views/auth.js';
import { renderDashboard } from './views/dashboard.js';
import { renderSubject } from './views/subject.js';
import { renderLesson } from './views/lesson.js';
import { renderExams } from './views/exams.js';
import { renderReview } from './views/review.js';
import { renderNotes } from './views/notes.js';
import { renderAchievements } from './views/achievements.js';
import { renderSearch } from './views/search.js';
import { renderSettings } from './views/settings.js';

const appEl = document.getElementById('app');
let activeCleanup = null;
let activeLessonKey = null;
let mobileMenuOpen = false;

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  store.setPref('theme', theme);
  if (store.user) store.update((d) => { d.settings.theme = theme; }, 'theme');
}

function parseHash() {
  const raw = (location.hash || '#/').slice(1);
  const [pathPart, qsPart] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(qsPart || ''));
  return { parts, query, raw };
}

function renderShell(activeRoute, currentSubject) {
  const subjects = getAllSubjectsSync();
  const d = store.data;
  const collapsed = !!d.settings?.sidebarCollapsed;
  const dark = document.documentElement.dataset.theme === 'dark';
  const isEnSubj = currentSubject?.lang === 'en' || !!currentSubject?.bilingual || activeRoute === 'exams' || activeRoute === 'review';
  const enTr = !!d.settings?.enTranslate;

  const navLink = (href, ic, label, isActive, extra = '') =>
    `<a class="nav-link ${isActive ? 'active' : ''}" href="${href}">${ic}<span>${esc(label)}</span>${extra}</a>`;

  appEl.innerHTML = `<div class="shell ${collapsed ? 'collapsed' : ''} ${mobileMenuOpen ? 'mobile-open' : ''}" id="shell">
    <div class="scrim" id="scrim"></div>
    <aside class="sidebar">
      <a class="brand" href="#/" style="color:inherit;text-decoration:none">
        <div class="brand-logo">${icon('bookOpen')}</div>
        <div class="brand-text">${t('brand')}<small>${t('brandSub')}</small></div>
      </a>

      <div class="nav-group">${t('navMain')}</div>
      ${navLink('#/', icon('home'), t('dashboard'), activeRoute === 'dashboard')}

      <div class="nav-group">${t('navSubjects')}</div>
      ${subjects
        .map((s) => navLink(`#/subject/${s.id}`, `<span class="dot" style="background:${s.color}"></span>`, s.title, currentSubject?.id === s.id, s.lang === 'en' ? `<span class="nav-badge">EN</span>` : ''))
        .join('')}

      <div class="nav-group">${t('navTools')}</div>
      ${navLink('#/exams', icon('clipboard'), t('exams'), activeRoute === 'exams')}
      ${navLink('#/review', icon('repeat'), t('review'), activeRoute === 'review', Object.keys(d.wrong || {}).length ? `<span class="nav-badge">${Object.keys(d.wrong).length}</span>` : '')}
      ${navLink('#/notes', icon('note'), t('notes'), activeRoute === 'notes')}
      ${navLink('#/achievements', icon('trophy'), t('achievements'), activeRoute === 'achievements')}
      ${navLink('#/search', icon('search'), t('search'), activeRoute === 'search')}

      <div class="sidebar-foot">
        ${navLink('#/settings', icon('settings'), t('settings'), activeRoute === 'settings')}
        <button type="button" class="nav-link desktop-only" id="btn-collapse" style="border:0;background:none;cursor:pointer;width:100%">
          ${icon('sidebar')}<span class="label">${collapsed ? t('expand') : t('collapse')}</span>
        </button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <button type="button" class="icon-btn mobile-only" id="btn-menu" aria-label="menu">${icon('menu')}</button>

        <div class="search-box">
          ${icon('search')}
          <input id="top-search" type="search" placeholder="${esc(t('searchPlaceholder'))}" autocomplete="off" />
          <kbd>Ctrl+K</kbd>
          <div class="search-pop hidden" id="search-pop"></div>
        </div>

        <div class="topbar-spacer"></div>

        ${isEnSubj ? `<button type="button" class="btn ${enTr ? 'btn-primary' : 'btn-soft'} btn-sm" id="btn-en-tr" title="${t('translateToggle')}">
          ${icon('languages')} <span>${enTr ? t('enWithAr') : t('enOnly')}</span>
        </button>` : ''}

        <a class="chip streak" href="#/achievements" title="${t('streak')}">${icon('flame')} <span>${d.streak?.current || 0}</span></a>
        <a class="chip xp" href="#/achievements" title="${t('xp')}">${icon('zap')} <span>${d.xp || 0}</span></a>

        <button type="button" class="icon-btn" id="btn-theme" title="${dark ? t('lightMode') : t('darkMode')}">
          ${icon(dark ? 'sun' : 'moon')}
        </button>
      </header>

      <main class="content" id="view"></main>
    </div>
  </div>`;

  // Shell events
  document.getElementById('btn-menu')?.addEventListener('click', () => {
    mobileMenuOpen = !mobileMenuOpen;
    document.getElementById('shell')?.classList.toggle('mobile-open', mobileMenuOpen);
  });
  document.getElementById('scrim')?.addEventListener('click', () => {
    mobileMenuOpen = false;
    document.getElementById('shell')?.classList.remove('mobile-open');
  });
  document.getElementById('btn-collapse')?.addEventListener('click', () => {
    const next = !store.data.settings.sidebarCollapsed;
    store.update((x) => { x.settings.sidebarCollapsed = next; }, 'sidebar');
    document.getElementById('shell')?.classList.toggle('collapsed', next);
  });
  document.getElementById('btn-theme')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    const btn = document.getElementById('btn-theme');
    if (btn) {
      btn.innerHTML = icon(next === 'dark' ? 'sun' : 'moon');
      btn.title = next === 'dark' ? t('lightMode') : t('darkMode');
    }
  });
  document.getElementById('btn-en-tr')?.addEventListener('click', () => {
    store.update((x) => { x.settings.enTranslate = !x.settings.enTranslate; }, 'enTranslate');
    route();
  });

  // Topbar instant search
  const sInput = document.getElementById('top-search');
  const sPop = document.getElementById('search-pop');
  let searchTimer = null;
  sInput?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    const val = sInput.value.trim();
    if (!val) { sPop.classList.add('hidden'); return; }
    searchTimer = setTimeout(async () => {
      const res = (await searchContent(val, store.data.notes || [])).slice(0, 8);
      sPop.innerHTML = res.length
        ? res.map((r) => `<a href="${esc(r.route)}"><span class="badge primary">${esc(r.kind)}</span><div style="min-width:0;flex:1"><div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.title)}</div><div class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.snippet)}</div></div></a>`).join('') + `<a href="#/search?q=${encodeURIComponent(val)}" style="justify-content:center;color:var(--primary);font-weight:600">عرض كل النتائج ←</a>`
        : `<div class="small muted" style="padding:12px;text-align:center">${t('noResults')}</div>`;
      sPop.classList.remove('hidden');
    }, 180);
  });
  sInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && sInput.value.trim()) {
      sPop.classList.add('hidden');
      location.hash = `#/search?q=${encodeURIComponent(sInput.value.trim())}`;
    } else if (e.key === 'Escape') { sPop.classList.add('hidden'); sInput.blur(); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search-box')) sPop?.classList.add('hidden'); });
}

async function route() {
  if (!store.user) return;
  activeCleanup?.();
  activeCleanup = null;
  activeLessonKey = null;
  mobileMenuOpen = false;

  const { parts, query } = parseHash();
  const page = parts[0] || 'dashboard';

  // Determine active subject (for automatic English LTR mode!)
  let currentSubject = null;
  if (page === 'subject' && parts[1]) currentSubject = getSubjectSync(parts[1]);
  else if (page === 'lesson' && parts[1]) currentSubject = getSubjectSync(parts[1]);

  // Switch UI language automatically: English inside English subject, Arabic everywhere else
  setLang(currentSubject?.lang === 'en' ? 'en' : 'ar');
  document.title = currentSubject ? `${currentSubject.title} | ${t('brand')}` : `${t('brand')} | منصة الدراسة التفاعلية`;

  renderShell(page, currentSubject);
  const view = document.getElementById('view');

  if (page === 'dashboard' || !parts.length) {
    renderDashboard(view);
  } else if (page === 'subject') {
    renderSubject(view, parts[1]);
  } else if (page === 'lesson') {
    activeLessonKey = lessonKey(parts[1], parts[2]);
    activeCleanup = await renderLesson(view, parts[1], parts[2], query.tab || 'lesson');
  } else if (page === 'exams') {
    activeCleanup = await renderExams(view, query);
  } else if (page === 'review') {
    activeCleanup = await renderReview(view, query);
  } else if (page === 'notes') {
    renderNotes(view);
  } else if (page === 'achievements') {
    renderAchievements(view);
  } else if (page === 'search') {
    await renderSearch(view, query.q || '');
  } else if (page === 'settings') {
    renderSettings(view, applyTheme, async () => {
      await auth.logout();
      store.unload();
      setLang('ar');
      renderAuth(appEl, onSignedIn);
    });
  } else {
    renderDashboard(view);
  }
  scrollTo({ top: 0 });
}

async function onSignedIn(user) {
  await store.load(user);
  if (store.data.settings.theme) document.documentElement.dataset.theme = store.data.settings.theme;
  document.documentElement.classList.toggle('reduce-motion', !!store.data.settings.reducedMotion);
  startStudyTimer(() => activeLessonKey);
  if (!location.hash || location.hash === '#') location.hash = '#/';
  await route();
}

// Global shortcuts & badge celebrations
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    document.getElementById('top-search')?.focus();
  }
});
window.addEventListener('hashchange', () => route());
onBadgeEarned((b) => {
  const title = getLang() === 'en' ? b.titleEn : b.titleAr;
  toast(`${b.icon} شارة إنجاز جديدة: ${title}!`, 'xp', 4500);
  confetti(90);
});

// Boot: open straight into the dashboard with automatic local saving (no login wall).
async function boot() {
  try {
    await loadSubjects();
  } catch (e) {
    console.error('Failed to load subjects:', e);
  }
  let user = await auth.current();
  if (!user) {
    const saved = JSON.parse(localStorage.getItem('mudhakara:profile') || '{}');
    user = { uid: 'local_student', name: saved.name || 'طالب دفعة 48', email: '', cloud: false, direct: true };
  }
  await onSignedIn(user);
}
boot();
