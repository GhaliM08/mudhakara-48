// Settings & Account page: Theme, Reduced Motion, English Translation default, Daily Targets,
// Profile & Password, Export/Import JSON backup, Reset progress.
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { store } from '../store.js';
import { auth } from '../auth.js';
import { esc, toast, openModal } from '../ui.js';

export function renderSettings(container, onThemeChange, onLogout) {
  function draw() {
    const s = store.data.settings || {};
    const dark = document.documentElement.dataset.theme === 'dark';

    container.innerHTML = `<div class="stack-lg page-enter" style="max-width:860px">
      <div class="page-head"><div><h1>${t('settings')}</h1><p>خصّص المظهر والحركة وإعدادات الحساب والنسخ الاحتياطي.</p></div></div>

      <div class="card">
        <div class="card-title">${icon('sun')} ${t('appearance')}</div>
        <div class="setting-row">
          <div><div class="t">${dark ? t('darkMode') : t('lightMode')}</div><div class="d">تبديل ألوان المنصة بين الوضع النهاري والليلي.</div></div>
          <label class="switch"><input type="checkbox" id="st-dark" ${dark ? 'checked' : ''} /><span></span></label>
        </div>
        <div class="setting-row">
          <div><div class="t">${t('reduceMotion')}</div><div class="d">${t('reduceMotionDesc')}</div></div>
          <label class="switch"><input type="checkbox" id="st-motion" ${s.reducedMotion ? 'checked' : ''} /><span></span></label>
        </div>
        <div class="setting-row">
          <div><div class="t">إظهار الترجمة العربية داخل قسم اللغة الإنجليزية افتراضياً</div><div class="d">يمكنك التبديل أيضاً من الشريط العلوي داخل قسم اللغة الإنجليزية.</div></div>
          <label class="switch"><input type="checkbox" id="st-entr" ${s.enTranslate ? 'checked' : ''} /><span></span></label>
        </div>
        <div class="setting-row">
          <div><div class="t">هدف المذاكرة اليومي (دقائق)</div><div class="d">يُستخدم في تتبع أهدافك اليومية والأسبوعية.</div></div>
          <input class="input" id="st-mins" type="number" min="5" max="300" value="${s.dailyMinutes || 30}" style="width:100px" />
        </div>
      </div>

      <div class="card">
        <div class="card-title">${icon('user')} ${t('account')}</div>
        <div class="setting-row">
          <div><div class="t">${esc(store.user?.name || '')}</div><div class="d">${store.user?.direct ? 'حفظ تلقائي محلي على هذا الجهاز (بدون تسجيل دخول)' : `${esc(store.user?.email || '')} · ${auth.mode === 'cloud' ? 'مزامنة سحابية (Firebase)' : 'حساب محلي'}`}</div></div>
          <button type="button" class="btn btn-ghost btn-sm" id="st-name">${icon('edit')} تعديل الاسم</button>
        </div>
        ${!store.user?.direct && auth.mode === 'local' ? `<div class="setting-row">
          <div><div class="t">كلمة المرور</div><div class="d">تُحفظ مشفّرة بخوارزمية PBKDF2-SHA256.</div></div>
          <button type="button" class="btn btn-ghost btn-sm" id="st-pw">${icon('lock')} تغيير كلمة المرور</button>
        </div>` : ''}
        ${!store.user?.direct ? `<div class="setting-row">
          <div><div class="t">${t('logout')}</div><div class="d">يمكنك تسجيل الدخول مجدداً في أي وقت.</div></div>
          <button type="button" class="btn btn-danger btn-sm" id="st-logout">${icon('logout')} ${t('logout')}</button>
        </div>` : ''}
      </div>

      <div class="card">
        <div class="card-title">${icon('cloud')} ${t('backup')}</div>
        <div class="setting-row">
          <div><div class="t">${t('exportData')}</div><div class="d">حمّل نسخة كاملة من تقدمك ونتائجك وملاحظاتك لنقلها لجهاز آخر.</div></div>
          <button type="button" class="btn btn-soft btn-sm" id="st-export">${icon('download')} تصدير</button>
        </div>
        <div class="setting-row">
          <div><div class="t">${t('importData')}</div><div class="d">استعد بياناتك من ملف JSON تم تصديره سابقاً.</div></div>
          <label class="btn btn-ghost btn-sm" style="cursor:pointer">${icon('upload')} استيراد<input type="file" id="st-import" accept=".json" class="hidden" /></label>
        </div>
        <div class="setting-row">
          <div><div class="t">${t('resetData')}</div><div class="d">يمسح التقدم ونتائج الاختبارات (لا يؤثر على محتوى المواد).</div></div>
          <button type="button" class="btn btn-danger btn-sm" id="st-reset">${icon('trash')} إعادة تعيين</button>
        </div>
      </div>
    </div>`;

    container.querySelector('#st-dark').addEventListener('change', (e) => { onThemeChange(e.target.checked ? 'dark' : 'light'); draw(); });
    container.querySelector('#st-motion').addEventListener('change', (e) => {
      const on = e.target.checked;
      document.documentElement.classList.toggle('reduce-motion', on);
      store.setPref('reducedMotion', on);
      store.update((d) => { d.settings.reducedMotion = on; });
    });
    container.querySelector('#st-entr').addEventListener('change', (e) => {
      store.update((d) => { d.settings.enTranslate = e.target.checked; });
    });
    container.querySelector('#st-mins').addEventListener('change', (e) => {
      const v = Math.max(5, Math.min(300, Number(e.target.value) || 30));
      store.update((d) => { d.settings.dailyMinutes = v; });
      toast('تم حفظ الهدف اليومي', 'success');
    });

    container.querySelector('#st-name').addEventListener('click', () => {
      openModal({
        title: 'تعديل الاسم',
        html: `<div class="field"><label>الاسم</label><input class="input" id="rn-in" value="${esc(store.user?.name || '')}" /></div>`,
        actions: [
          { label: t('cancel'), cls: 'btn-ghost' },
          { label: t('save'), cls: 'btn-primary', onClick: async (m) => {
            const name = m.querySelector('#rn-in').value.trim();
            if (name.length < 2) return true;
            if (store.user?.direct) {
              store.user.name = name;
              localStorage.setItem('mudhakara:profile', JSON.stringify({ name }));
            } else {
              await auth.updateName(store.user, name);
            }
            toast('تم تحديث الاسم', 'success');
            draw();
          } },
        ],
      });
    });

    container.querySelector('#st-pw')?.addEventListener('click', () => {
      openModal({
        title: 'تغيير كلمة المرور',
        html: `<div class="stack">
          <div class="field"><label>كلمة المرور الحالية</label><input class="input ltr" type="password" id="pw-old" /></div>
          <div class="field"><label>كلمة المرور الجديدة (8 أحرف فأكثر)</label><input class="input ltr" type="password" id="pw-new" /></div>
        </div>`,
        actions: [
          { label: t('cancel'), cls: 'btn-ghost' },
          { label: t('save'), cls: 'btn-primary', onClick: async (m) => {
            try {
              await auth.changePassword(store.user, m.querySelector('#pw-old').value, m.querySelector('#pw-new').value);
              toast('تم تغيير كلمة المرور بنجاح', 'success');
            } catch {
              toast('تأكد من كلمة المرور الحالية وطول الجديدة', 'danger');
              return true;
            }
          } },
        ],
      });
    });

    container.querySelector('#st-logout')?.addEventListener('click', onLogout);

    container.querySelector('#st-export').addEventListener('click', () => {
      const blob = new Blob([store.exportJSON()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `mudhakara-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      toast('تم تنزيل النسخة الاحتياطية', 'success');
    });

    container.querySelector('#st-import').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        store.importJSON(await f.text());
        toast('تم استيراد البيانات بنجاح', 'success');
        draw();
      } catch { toast('ملف غير صالح', 'danger'); }
    });

    container.querySelector('#st-reset').addEventListener('click', () => {
      openModal({
        title: 'تأكيد إعادة التعيين',
        html: '<p>سيتم مسح جميع تقدمك في الدروس ونتائج الاختبارات والبطاقات. هل أنت متأكد؟</p>',
        actions: [
          { label: t('cancel'), cls: 'btn-ghost' },
          { label: 'نعم، إعادة تعيين', cls: 'btn-danger', onClick: () => { store.resetAll(); toast('تمت إعادة التعيين', 'info'); draw(); } },
        ],
      });
    });
  }

  draw();
}
