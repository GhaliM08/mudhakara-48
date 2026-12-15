// Notes, Study Tasks, Daily/Weekly Goals, and Favorite Lessons.
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { store, today, uid } from '../store.js';
import { getAllSubjectsSync, getAllLessonsFlat } from '../content.js';
import { esc, openModal, toast } from '../ui.js';
import { awardXP } from '../gamify.js';

export function renderNotes(container) {
  let tab = 'notes'; // notes | tasks | goals | favs

  function draw() {
    const d = store.data;
    const subjects = getAllSubjectsSync();
    const allLessons = getAllLessonsFlat();
    const lessonMap = new Map(allLessons.map((l) => [l.key, l]));

    let bodyHtml = '';
    if (tab === 'notes') {
      const notes = d.notes || [];
      bodyHtml = `<div class="stack">
        <div class="row between">
          <span class="muted small">${notes.length} ملاحظة</span>
          <button type="button" class="btn btn-primary btn-sm" id="add-note">${icon('plus')} ${t('newNote')}</button>
        </div>
        ${notes.length
          ? `<div class="grid grid-3 reveal">${notes
              .map(
                (n) => `<div class="card note-card">
                <div class="row between">
                  <strong>${esc(n.title || 'بدون عنوان')}</strong>
                  <div class="row" style="gap:4px">
                    <button type="button" class="icon-btn sm" data-edit-note="${n.id}">${icon('edit')}</button>
                    <button type="button" class="icon-btn sm" data-del-note="${n.id}">${icon('trash')}</button>
                  </div>
                </div>
                <div class="body">${esc(n.body)}</div>
                <div class="foot">
                  <span>${new Date(n.updated || n.created).toLocaleDateString('ar-SA')}</span>
                  ${n.lessonKey && lessonMap.get(n.lessonKey) ? `<a style="margin-inline-start:auto" href="#/lesson/${n.lessonKey}">${esc(lessonMap.get(n.lessonKey).title)}</a>` : ''}
                </div>
              </div>`
              )
              .join('')}</div>`
          : `<div class="card empty">${icon('note')}<h3>لا توجد ملاحظات بعد</h3><p class="small">دوّن ملاحظاتك وأهم الأفكار للعودة إليها قبل الاختبارات.</p></div>`}
      </div>`;
    } else if (tab === 'tasks') {
      const tasks = d.tasks || [];
      bodyHtml = `<div class="stack">
        <form class="card row" id="task-form">
          <input class="input" id="tk-title" style="flex:2;min-width:200px" placeholder="${t('addTask')}" required />
          <select class="select" id="tk-subj" style="flex:1;min-width:140px">
            <option value="">عام</option>
            ${subjects.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join('')}
          </select>
          <input class="input" id="tk-due" type="date" style="width:160px" />
          <button type="submit" class="btn btn-primary">${icon('plus')} إضافة</button>
        </form>
        ${tasks.length
          ? `<div class="stack">${tasks
              .map((tk) => {
                const late = tk.due && !tk.done && tk.due < today();
                const subj = subjects.find((s) => s.id === tk.subjectId);
                return `<div class="task-row ${tk.done ? 'done' : ''}">
                  <button type="button" class="cbx ${tk.done ? 'on' : ''}" data-tk-toggle="${tk.id}">${icon('check')}</button>
                  <div class="t">
                    <div>${esc(tk.title)}</div>
                    ${subj ? `<span class="badge" style="margin-top:4px">${esc(subj.title)}</span>` : ''}
                  </div>
                  ${tk.due ? `<span class="due ${late ? 'late' : ''}">${esc(tk.due)}</span>` : ''}
                  <button type="button" class="icon-btn sm" data-tk-del="${tk.id}">${icon('trash')}</button>
                </div>`;
              })
              .join('')}</div>`
          : `<div class="card empty">${icon('calendar')}<h3>قائمة مهامك فارغة</h3></div>`}
      </div>`;
    } else if (tab === 'goals') {
      const dayAct = d.activity?.[today()] || { minutes: 0, xp: 0, lessons: 0, questions: 0 };
      const weekMins = Array.from({ length: 7 }, (_, i) => d.activity?.[today(new Date(Date.now() - i * 86400000))]?.minutes || 0).reduce((a, b) => a + b, 0);
      const dailyTarget = d.settings?.dailyMinutes || 30;
      const dailyXpTarget = d.settings?.dailyXP || 50;
      const customGoals = d.goals || [];
      bodyHtml = `<div class="stack">
        <div class="grid grid-3">
          <div class="card stack">
            <div class="row between"><strong>هدف المذاكرة اليومي</strong><span class="badge primary">${dayAct.minutes}/${dailyTarget} د</span></div>
            <div class="progress"><i style="width:${Math.min(100, Math.round((dayAct.minutes / dailyTarget) * 100))}%"></i></div>
          </div>
          <div class="card stack">
            <div class="row between"><strong>هدف النقاط اليومي</strong><span class="badge primary">${dayAct.xp}/${dailyXpTarget} XP</span></div>
            <div class="progress"><i style="width:${Math.min(100, Math.round((dayAct.xp / dailyXpTarget) * 100))}%"></i></div>
          </div>
          <div class="card stack">
            <div class="row between"><strong>هدف الأسبوع</strong><span class="badge primary">${weekMins}/${dailyTarget * 5} د</span></div>
            <div class="progress"><i style="width:${Math.min(100, Math.round((weekMins / (dailyTarget * 5)) * 100))}%"></i></div>
          </div>
        </div>
        <form class="card row" id="goal-form">
          <input class="input" id="g-title" style="flex:2;min-width:200px" placeholder="أضف هدفاً شخصياً (مثال: إنهاء الوحدة الأولى هذا الأسبوع)…" required />
          <select class="select" id="g-period" style="width:140px"><option value="daily">يومي</option><option value="weekly">أسبوعي</option></select>
          <button type="submit" class="btn btn-primary">${icon('plus')} إضافة هدف</button>
        </form>
        <div class="stack">
          ${customGoals
            .map(
              (g) => `<div class="task-row ${g.done ? 'done' : ''}">
              <button type="button" class="cbx ${g.done ? 'on' : ''}" data-g-toggle="${g.id}">${icon('check')}</button>
              <div class="t">${esc(g.title)} <span class="badge">${g.period === 'weekly' ? 'أسبوعي' : 'يومي'}</span></div>
              <button type="button" class="icon-btn sm" data-g-del="${g.id}">${icon('trash')}</button>
            </div>`
            )
            .join('')}
        </div>
      </div>`;
    } else if (tab === 'favs') {
      const favs = (d.favorites || []).map((k) => lessonMap.get(k)).filter(Boolean);
      bodyHtml = favs.length
        ? `<div class="list">${favs
            .map(
              (l) => `<a class="list-item" href="#/lesson/${l.subjectId}/${l.id}">
              <span class="dot" style="background:${l.subjectColor}"></span>
              <div class="grow"><div class="title">${esc(l.title)}</div><div class="sub">${esc(l.subjectTitle)} · ${esc(l.unitTitle)}</div></div>
              ${icon('chevron', 'flip-rtl')}
            </a>`
            )
            .join('')}</div>`
        : `<div class="card empty">${icon('star')}<h3>لا توجد دروس في المفضلة بعد</h3></div>`;
    }

    container.innerHTML = `<div class="stack-lg page-enter">
      <div class="page-head"><div><h1>${t('notes')}</h1><p>نظّم ملاحظاتك ومهامك وأهدافك الدراسية ودروسك المفضلة.</p></div></div>
      <div class="tabs">
        <button type="button" class="${tab === 'notes' ? 'on' : ''}" data-ntab="notes">${icon('note')} ${t('myNotes')} (${(d.notes || []).length})</button>
        <button type="button" class="${tab === 'tasks' ? 'on' : ''}" data-ntab="tasks">${icon('calendar')} ${t('tasks')} (${(d.tasks || []).filter((x) => !x.done).length})</button>
        <button type="button" class="${tab === 'goals' ? 'on' : ''}" data-ntab="goals">${icon('target')} ${t('goals')}</button>
        <button type="button" class="${tab === 'favs' ? 'on' : ''}" data-ntab="favs">${icon('star')} ${t('favorites')} (${(d.favorites || []).length})</button>
      </div>
      ${bodyHtml}
    </div>`;

    container.querySelectorAll('[data-ntab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.ntab; draw(); }));

    const openNoteEditor = (existing = null) => {
      openModal({
        title: existing ? 'تعديل الملاحظة' : t('newNote'),
        html: `<div class="stack">
          <div class="field"><label>العنوان</label><input id="ne-t" class="input" value="${esc(existing?.title || '')}" /></div>
          <div class="field"><label>المحتوى</label><textarea id="ne-b" class="textarea">${esc(existing?.body || '')}</textarea></div>
        </div>`,
        actions: [
          { label: t('cancel'), cls: 'btn-ghost' },
          {
            label: t('save'),
            cls: 'btn-primary',
            onClick: (m) => {
              const title = m.querySelector('#ne-t').value.trim();
              const body = m.querySelector('#ne-b').value.trim();
              if (!body) return true;
              store.update((x) => {
                if (existing) {
                  const it = x.notes.find((n) => n.id === existing.id);
                  if (it) { it.title = title || 'ملاحظة'; it.body = body; it.updated = Date.now(); }
                } else {
                  x.notes = [{ id: uid(), title: title || 'ملاحظة', body, created: Date.now(), updated: Date.now() }, ...(x.notes || [])];
                }
              });
              if (!existing) awardXP(5, 'ملاحظة جديدة');
              toast('تم الحفظ', 'success');
              draw();
            },
          },
        ],
      });
    };

    container.querySelector('#add-note')?.addEventListener('click', () => openNoteEditor());
    container.querySelectorAll('[data-edit-note]').forEach((b) => b.addEventListener('click', () => openNoteEditor((d.notes || []).find((n) => n.id === b.dataset.editNote))));
    container.querySelectorAll('[data-del-note]').forEach((b) => b.addEventListener('click', () => {
      store.update((x) => { x.notes = (x.notes || []).filter((n) => n.id !== b.dataset.delNote); });
      draw();
    }));

    container.querySelector('#task-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = container.querySelector('#tk-title').value.trim();
      if (!title) return;
      store.update((x) => {
        x.tasks = [{ id: uid(), title, subjectId: container.querySelector('#tk-subj').value, due: container.querySelector('#tk-due').value, done: false, created: Date.now() }, ...(x.tasks || [])];
      });
      draw();
    });
    container.querySelectorAll('[data-tk-toggle]').forEach((b) => b.addEventListener('click', () => {
      let gained = false;
      store.update((x) => {
        const it = x.tasks.find((k) => k.id === b.dataset.tkToggle);
        if (it) { it.done = !it.done; if (it.done) gained = true; }
      });
      if (gained) awardXP(10, 'إنجاز مهمة دراسية');
      draw();
    }));
    container.querySelectorAll('[data-tk-del]').forEach((b) => b.addEventListener('click', () => {
      store.update((x) => { x.tasks = x.tasks.filter((k) => k.id !== b.dataset.tkDel); });
      draw();
    }));

    container.querySelector('#goal-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = container.querySelector('#g-title').value.trim();
      if (!title) return;
      store.update((x) => { x.goals = [{ id: uid(), title, period: container.querySelector('#g-period').value, done: false }, ...(x.goals || [])]; });
      draw();
    });
    container.querySelectorAll('[data-g-toggle]').forEach((b) => b.addEventListener('click', () => {
      store.update((x) => { const g = x.goals.find((k) => k.id === b.dataset.gToggle); if (g) g.done = !g.done; });
      draw();
    }));
    container.querySelectorAll('[data-g-del]').forEach((b) => b.addEventListener('click', () => {
      store.update((x) => { x.goals = x.goals.filter((k) => k.id !== b.dataset.gDel); });
      draw();
    }));
  }

  draw();
}
