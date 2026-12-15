// Interactive diagrams renderer: flow, cycle, mindmap, timeline, compare, hierarchy, cards.
import { icon } from './icons.js';
import { esc, fmt } from './ui.js';
import { t } from './i18n.js';

let seq = 0;

export function renderDiagram(b, showAr = false) {
  const id = `dg-${++seq}`;
  const title = esc(b.title || '');
  const titleAr = showAr && b.titleAr ? `<span class="tr">${esc(b.titleAr)}</span>` : '';
  let body = '';
  let hasDetail = true;

  if (b.kind === 'flow') {
    body = `<div class="flow play" data-flow>${(b.steps || [])
      .map(
        (st, i) => `
      <button type="button" class="d-node" style="--i:${i * 2}" data-dg-node data-label="${esc(st.label)}" data-detail="${esc(st.detail || '')}" data-ar="${esc(st.ar || '')}">
        ${fmt(st.label)}
      </button>${i < b.steps.length - 1 ? `<span class="arrow flip-rtl" style="--i:${i * 2 + 1}">${icon('arrowR')}</span>` : ''}`
      )
      .join('')}</div>`;
  } else if (b.kind === 'cycle') {
    const steps = b.steps || [];
    const n = steps.length || 1;
    body = `<div class="cycle"><div class="ring-path"></div>${steps
      .map((st, i) => {
        const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
        const x = 50 + 38 * Math.cos(angle);
        const y = 50 + 38 * Math.sin(angle);
        return `<button type="button" class="d-node" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%" data-dg-node data-label="${esc(st.label)}" data-detail="${esc(st.detail || '')}" data-ar="${esc(st.ar || '')}">${fmt(st.label)}</button>`;
      })
      .join('')}</div>`;
  } else if (b.kind === 'mindmap') {
    body = `<div class="mindmap">
      <button type="button" class="d-node center" data-dg-node data-label="${esc(b.center)}" data-detail="${esc(b.centerDetail || b.title || '')}">${fmt(b.center)}</button>
      <div class="branches">${(b.branches || [])
        .map(
          (br) => `<div class="branch">
          <button type="button" class="d-node" data-dg-node data-label="${esc(br.label)}" data-detail="${esc(br.detail || '')}" data-ar="${esc(br.ar || '')}">${fmt(br.label)}</button>
          ${(br.children || [])
            .map((ch) => `<button type="button" class="d-node child" data-dg-node data-label="${esc(ch.label)}" data-detail="${esc(ch.detail || '')}" data-ar="${esc(ch.ar || '')}">${fmt(ch.label)}</button>`)
            .join('')}
        </div>`
        )
        .join('')}</div>
    </div>`;
  } else if (b.kind === 'timeline') {
    body = `<div class="timeline">${(b.events || [])
      .map(
        (ev) => `<button type="button" class="d-node ev" data-dg-node data-label="${esc(ev.label)}" data-detail="${esc(ev.detail || '')}" data-ar="${esc(ev.ar || '')}">
        ${ev.when ? `<span class="when">${esc(ev.when)}</span>` : ''}${fmt(ev.label)}
      </button>`
      )
      .join('')}</div>`;
  } else if (b.kind === 'compare') {
    hasDetail = false;
    const cols = b.columns || [];
    const colsStyle = `grid-template-columns: minmax(120px, 180px) repeat(${cols.length}, minmax(130px, 1fr))`;
    body = `<div class="compare-grid" style="${colsStyle}" data-compare>
      <div class="cell head"></div>
      ${cols.map((c, ci) => `<button type="button" class="cell head" style="cursor:pointer" data-cmp-col="${ci}">${fmt(c)}</button>`).join('')}
      ${(b.rows || [])
        .map(
          (r) => `<div class="cell rowlabel">${fmt(r.label)}</div>
          ${(r.cells || []).map((c, ci) => `<div class="cell" data-col="${ci}">${fmt(c)}</div>`).join('')}`
        )
        .join('')}
    </div>`;
  } else if (b.kind === 'hierarchy') {
    const walk = (node) => `<li>
      <button type="button" class="d-node" data-dg-node data-label="${esc(node.label)}" data-detail="${esc(node.detail || '')}" data-ar="${esc(node.ar || '')}">${fmt(node.label)}</button>
      ${node.children?.length ? `<ul>${node.children.map(walk).join('')}</ul>` : ''}
    </li>`;
    body = `<div class="hier"><ul>${b.root ? walk(b.root) : ''}</ul></div>`;
  } else if (b.kind === 'cards') {
    hasDetail = false;
    body = `<div class="concept-cards">${(b.items || [])
      .map(
        (it) => `<div class="flip" tabindex="0" role="button" data-flip>
        <div class="flip-inner">
          <div class="flip-face front">${fmt(it.label)}<span class="small muted" style="font-weight:400;margin-top:6px">${t('flipCard')}</span></div>
          <div class="flip-face back"><div>${fmt(it.detail)}${showAr && it.ar ? `<span class="tr">${esc(it.ar)}</span>` : ''}</div></div>
        </div>
      </div>`
      )
      .join('')}</div>`;
  }

  return `<div class="diagram" id="${id}" data-show-ar="${showAr ? '1' : '0'}">
    <div class="diagram-title">
      ${icon('diagram')} <span>${title}</span>
      ${b.kind === 'flow' ? `<button type="button" class="btn btn-ghost btn-sm" style="margin-inline-start:auto" data-replay>${icon('rotate')} ${t('replayAnim')}</button>` : ''}
    </div>
    ${titleAr}
    ${body}
    ${hasDetail ? `<div class="diagram-detail" data-dg-detail><span class="muted">${t('clickToExplain')}</span></div>` : ''}
  </div>`;
}

export function bindDiagrams(root) {
  root.querySelectorAll('.diagram').forEach((dg) => {
    const detail = dg.querySelector('[data-dg-detail]');
    const showAr = dg.dataset.showAr === '1';
    dg.addEventListener('click', (e) => {
      const node = e.target.closest('[data-dg-node]');
      if (node && detail) {
        dg.querySelectorAll('[data-dg-node].on').forEach((n) => n.classList.remove('on'));
        node.classList.add('on');
        const lbl = node.dataset.label || '';
        const det = node.dataset.detail || '';
        const ar = showAr && node.dataset.ar ? `<span class="tr">${esc(node.dataset.ar)}</span>` : '';
        detail.innerHTML = `<b>${fmt(lbl)}</b>${det ? `<div style="margin-top:4px">${fmt(det)}</div>` : ''}${ar}`;
        return;
      }
      if (e.target.closest('[data-replay]')) {
        const flow = dg.querySelector('[data-flow]');
        if (flow) {
          flow.classList.remove('play');
          void flow.offsetWidth;
          flow.classList.add('play');
        }
        return;
      }
      const flip = e.target.closest('[data-flip]');
      if (flip) { flip.classList.toggle('on'); return; }
      const colBtn = e.target.closest('[data-cmp-col]');
      if (colBtn) {
        const ci = colBtn.dataset.cmpCol;
        const already = colBtn.dataset.active === '1';
        dg.querySelectorAll('[data-cmp-col]').forEach((b) => delete b.dataset.active);
        dg.querySelectorAll('[data-col]').forEach((c) => c.classList.remove('dim'));
        if (!already) {
          colBtn.dataset.active = '1';
          dg.querySelectorAll('[data-col]').forEach((c) => { if (c.dataset.col !== ci) c.classList.add('dim'); });
        }
      }
    });
    dg.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-flip]')) {
        e.preventDefault();
        e.target.closest('[data-flip]').classList.toggle('on');
      }
    });
  });
}
