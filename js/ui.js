// Shared UI utilities: escaping, rich inline text, syntax highlighting, toasts, modals, charts, confetti.
import { icon } from './icons.js';
import { t, getLang } from './i18n.js';
import { getSourceInfo } from './content.js';
import { store } from './store.js';
import { renderMath } from './math.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Inline markdown-lite: **bold**, `code`, ==highlight==, $math$, \n */
export function fmt(str) {
  if (!str) return '';
  // Protect inline code & math BEFORE escaping so math operators (<, >, &) pass cleanly to KaTeX
  const tokens = [];
  const hold = (html) => { tokens.push(html); return `\u0000${tokens.length - 1}\u0000`; };
  let s = String(str);
  s = s.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${esc(c)}</code>`));
  s = s.replace(/\$([^$\n]+)\$/g, (_, m) => hold(renderMath(m, false)));
  s = esc(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/==([^=]+)==/g, '<mark>$1</mark>');
  s = s.replace(/\n/g, '<br>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
  return s;
}

/** Lightweight Python / SQL / JS syntax highlighter (single-pass, no placeholder collisions). */
export function highlightCode(code, lang = 'python') {
  const s = esc(code || '');
  const l = (lang || '').toLowerCase();
  if (!['python', 'py', 'js', 'javascript', 'sql'].includes(l)) return s;
  const kwPattern = l === 'sql'
    ? '\\b(?:SELECT|FROM|WHERE|JOIN|INNER|LEFT|RIGHT|GROUP BY|ORDER BY|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|AND|OR|NOT|AS|DISTINCT|LIMIT|HAVING|COUNT|SUM|AVG|MAX|MIN)\\b'
    : '\\b(?:def|return|if|elif|else|for|while|in|not|and|or|is|None|True|False|import|from|as|class|try|except|finally|with|open|break|continue|pass|lambda|yield|global|nonlocal|raise|assert|del|range|len|print|input|int|float|str|bool|list|dict|tuple|set|type|sum|min|max|sorted|enumerate|zip|map|filter|abs|round)\\b';
  const commentPattern = l === 'sql' ? '--[^\\n]*' : (l === 'js' || l === 'javascript') ? '\\/\\/[^\\n]*' : '#[^\\n]*';
  const strPattern = '(?:&quot;(?:\\\\.|[^&]|&(?!quot;))*?&quot;|&#39;(?:\\\\.|[^&]|&(?!#39;))*?&#39;)';
  const entityPattern = '&(?:#\\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);';
  const numPattern = '\\b\\d+(?:\\.\\d+)?\\b';
  const rx = new RegExp(
    `(${strPattern})|(${commentPattern})|(${entityPattern})|(${kwPattern})|(${numPattern})`,
    l === 'sql' ? 'gi' : 'g'
  );
  return s.replace(rx, (m, str, com, ent, kw, num) => {
    if (str) return `<span class="tok-s">${str}</span>`;
    if (com) return `<span class="tok-c">${com}</span>`;
    if (ent) return ent;
    if (kw) return `<span class="tok-k">${kw}</span>`;
    if (num) return `<span class="tok-n">${num}</span>`;
    return m;
  });
}

/** Render source citation badge(s). */
export function renderSrc(src, subject) {
  if (!src || !subject) return '';
  const list = Array.isArray(src) ? src : [src];
  return list
    .map((item) => {
      if (!item || !item.file) return '';
      const info = getSourceInfo(subject, item.file);
      const shortName = info ? info.name.replace(/\.pdf$/i, '').slice(0, 34) : item.file;
      const pageTxt = item.page ? ` · ${t('sourcePage')} ${item.page}` : item.slide ? ` · ${t('sourceSlide')} ${item.slide}` : '';
      const unitTxt = item.unit ? ` (${item.unit})` : '';
      const label = `${shortName}${unitTxt}${pageTxt}`;
      const url = info?.url || '#';
      return `<a class="src-tag" href="${esc(url)}" target="_blank" rel="noopener" title="${esc((info?.name || item.file) + pageTxt)}">${icon('file')} ${esc(label)}</a>`;
    })
    .join('');
}

/** Toast notification. */
export function toast(message, kind = 'info', duration = 3400) {
  const root = document.getElementById('toasts');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  const ic = kind === 'xp' ? 'zap' : kind === 'success' ? 'check' : kind === 'danger' ? 'alert' : 'info';
  const tone = kind === 'xp' ? '' : `tone-${kind}`;
  el.innerHTML = `<span class="ti ${tone}">${icon(ic)}</span><span>${esc(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, duration);
}

/** Modal dialog. */
export function openModal({ title, html, actions = [], wide = false, onMount = null }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-back" data-close-modal>
      <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
        <div class="row between" style="margin-bottom:10px">
          <h3 style="margin:0">${title}</h3>
          <button class="icon-btn sm" data-close-btn aria-label="close">${icon('x')}</button>
        </div>
        <div class="modal-body">${html}</div>
        ${actions.length ? `<div class="modal-actions">${actions.map((a, i) => `<button class="btn ${a.cls || 'btn-ghost'}" data-ma="${i}">${a.label}</button>`).join('')}</div>` : ''}
      </div>
    </div>`;
  const back = root.querySelector('.modal-back');
  const close = () => { root.innerHTML = ''; };
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close-btn]')) close(); });
  actions.forEach((a, i) => {
    root.querySelector(`[data-ma="${i}"]`)?.addEventListener('click', () => {
      const keep = a.onClick?.(root, close);
      if (keep !== true) close();
    });
  });
  onMount?.(root, close);
  return close;
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

/** Celebratory confetti burst (respects reduced motion). */
export function confetti(count = 70) {
  if (store.data?.settings?.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.getElementById('fx');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = innerWidth);
  const h = (canvas.height = innerHeight);
  const colors = ['#6366f1', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899'];
  const parts = Array.from({ length: count }, () => ({
    x: w * (0.2 + Math.random() * 0.6),
    y: h * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -6 - Math.random() * 10,
    size: 6 + Math.random() * 6,
    rot: Math.random() * 360,
    vr: (Math.random() - 0.5) * 12,
    c: colors[Math.floor(Math.random() * colors.length)],
    life: 1,
  }));
  let frame = 0;
  function tick() {
    ctx.clearRect(0, 0, w, h);
    let alive = false;
    for (const p of parts) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.35;
      p.rot += p.vr;
      p.life -= 0.014;
      if (p.life > 0 && p.y < h + 20) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        ctx.restore();
      }
    }
    frame++;
    if (alive && frame < 140) requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, w, h);
  }
  requestAnimationFrame(tick);
}

/** Progress ring SVG. */
export function renderRing(pct, size = 76, stroke = 7, color = 'var(--primary)') {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c - (c * Math.max(0, Math.min(100, pct))) / 100;
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}"><circle class="track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/><circle class="bar" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" stroke="${color}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg>
    <span class="label" style="font-size:${Math.round(size * 0.24)}px">${pct}%</span>
  </div>`;
}

/** Interactive SVG line chart for score progression. */
export function renderLineChart(points) {
  if (!points.length) return `<div class="empty">${icon('chart')}<p>${getLang() === 'en' ? 'Take quizzes to see your performance chart.' : 'أجرِ بعض الاختبارات ليعرض الرسم البياني تطور مستواك.'}</p></div>`;
  const W = 480, H = 180, padL = 32, padR = 14, padT = 14, padB = 26;
  const iw = W - padL - padR, ih = H - padT - padB;
  const xs = points.map((_, i) => padL + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw));
  const ys = points.map((p) => padT + ih - (Math.max(0, Math.min(100, p.y)) / 100) * ih);
  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  const area = `${d} L${xs[xs.length - 1].toFixed(1)},${padT + ih} L${xs[0].toFixed(1)},${padT + ih} Z`;
  const grid = [0, 25, 50, 75, 100].map((v) => {
    const y = padT + ih - (v / 100) * ih;
    return `<line class="gridline" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"/><text class="axis-label" x="${padL - 6}" y="${y + 4}" text-anchor="end">${v}%</text>`;
  }).join('');
  const dots = points.map((p, i) => `<circle class="pt" cx="${xs[i].toFixed(1)}" cy="${ys[i].toFixed(1)}" r="4.5" data-tip="${esc(p.label + ': ' + p.y + '%')}"></circle>`).join('');
  const labels = points.map((p, i) => (points.length <= 8 || i % 2 === 0 ? `<text class="axis-label" x="${xs[i].toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(p.short)}</text>` : '')).join('');
  return `<div class="chart"><div class="chart-tip"></div><svg viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--primary)" stop-opacity=".28"/><stop offset="100%" stop-color="var(--primary)" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path class="area" d="${area}"/><path class="line draw" style="--len:1200" d="${d}"/>${dots}${labels}
  </svg></div>`;
}

/** Interactive SVG bar chart for 7-day study minutes. */
export function renderBarChart(bars) {
  const max = Math.max(15, ...bars.map((b) => b.y));
  const W = 480, H = 180, padL = 32, padR = 12, padT = 14, padB = 26;
  const iw = W - padL - padR, ih = H - padT - padB;
  const bw = Math.min(36, (iw / bars.length) * 0.56);
  const gap = iw / bars.length;
  const grid = [0, 0.5, 1].map((f) => {
    const y = padT + ih * (1 - f);
    return `<line class="gridline" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"/><text class="axis-label" x="${padL - 6}" y="${y + 4}" text-anchor="end">${Math.round(max * f)}</text>`;
  }).join('');
  const rects = bars.map((b, i) => {
    const h = (b.y / max) * ih;
    const x = padL + i * gap + (gap - bw) / 2;
    const y = padT + ih - h;
    return `<rect class="bar grow" style="animation-delay:${i * 0.06}s" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="6" data-tip="${esc(b.label + ': ' + b.y + ' ' + t('minutes'))}"/>
      <text class="axis-label" x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(b.short)}</text>`;
  }).join('');
  return `<div class="chart"><div class="chart-tip"></div><svg viewBox="0 0 ${W} ${H}">${grid}${rects}</svg></div>`;
}

export function bindChartTooltips(root) {
  root.querySelectorAll('.chart').forEach((ch) => {
    const tip = ch.querySelector('.chart-tip');
    if (!tip) return;
    ch.addEventListener('pointerover', (e) => {
      const el = e.target.closest('[data-tip]');
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cr = ch.getBoundingClientRect();
      tip.textContent = el.dataset.tip;
      tip.style.left = `${r.left - cr.left + r.width / 2}px`;
      tip.style.top = `${r.top - cr.top}px`;
      tip.classList.add('on');
    });
    ch.addEventListener('pointerout', (e) => { if (e.target.closest('[data-tip]')) tip.classList.remove('on'); });
  });
}

export function formatMinutes(mins) {
  mins = Math.round(mins || 0);
  if (mins < 60) return `${mins} ${t('minShort')}`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}${t('hrShort')} ${m}${t('minShort')}` : `${h} ${t('hours')}`;
}
