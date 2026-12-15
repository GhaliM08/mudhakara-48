// Internal Search page across subjects, units, lessons, sections, glossary, questions, and notes.
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { store } from '../store.js';
import { searchContent } from '../content.js';
import { esc } from '../ui.js';

const KIND_LABELS = {
  subject: 'مادة',
  unit: 'وحدة',
  lesson: 'درس',
  section: 'قسم',
  glossary: 'مصطلح',
  question: 'سؤال',
  note: 'ملاحظة',
};

export async function renderSearch(container, initialQ = '') {
  let q = initialQ || '';
  let kindFilter = 'all';

  async function draw() {
    const results = q.trim() ? await searchContent(q, store.data.notes || []) : [];
    const filtered = kindFilter === 'all' ? results : results.filter((r) => r.kind === kindFilter);

    container.innerHTML = `<div class="stack-lg page-enter">
      <div class="page-head"><div><h1>${t('search')}</h1><p>ابحث في جميع المواد والوحدات والدروس والمصطلحات والأسئلة وملاحظاتك.</p></div></div>

      <div class="card stack">
        <div class="row">
          <input class="input" id="s-input" value="${esc(q)}" placeholder="${esc(t('searchPlaceholder'))}" style="flex:1" autofocus />
          <button type="button" class="btn btn-primary" id="s-go">${icon('search')} ${t('search')}</button>
        </div>
        ${results.length ? `<div class="seg">
          <button type="button" class="${kindFilter === 'all' ? 'on' : ''}" data-kf="all">الكل (${results.length})</button>
          ${Object.entries(KIND_LABELS)
            .map(([k, lbl]) => {
              const cnt = results.filter((r) => r.kind === k).length;
              return cnt ? `<button type="button" class="${kindFilter === k ? 'on' : ''}" data-kf="${k}">${lbl} (${cnt})</button>` : '';
            })
            .join('')}
        </div>` : ''}
      </div>

      ${!q.trim()
        ? `<div class="card empty">${icon('search')}<h3>ابدأ بالكتابة للبحث</h3><p class="small">مثال: Python، دالة، Derivative، Data Science، Dictionary…</p></div>`
        : filtered.length
        ? `<div class="list">${filtered
            .map(
              (r) => `<a class="list-item search-result" href="${esc(r.route)}">
              <span class="badge primary kind">${KIND_LABELS[r.kind] || r.kind}</span>
              <div class="grow">
                <div class="title">${esc(r.title)}</div>
                <div class="snippet">${esc(r.snippet)}</div>
              </div>
              ${icon('chevron', 'flip-rtl')}
            </a>`
            )
            .join('')}</div>`
        : `<div class="card empty">${icon('search')}<h3>${t('noResults')}</h3></div>`}
    </div>`;

    const input = container.querySelector('#s-input');
    const run = () => { q = input.value; draw(); };
    container.querySelector('#s-go').addEventListener('click', run);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
    container.querySelectorAll('[data-kf]').forEach((b) => b.addEventListener('click', () => { kindFilter = b.dataset.kf; draw(); }));
  }

  await draw();
}
