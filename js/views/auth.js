// Auth view: Sign in / Register with password strength meter and local/cloud indicator.
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { auth, passwordStrength } from '../auth.js';
import { esc } from '../ui.js';

export function renderAuth(root, onSignedIn) {
  let mode = 'login'; // 'login' | 'register'

  function draw() {
    const isReg = mode === 'register';
    root.innerHTML = `<div class="auth-page">
      <div class="auth-art">
        <div class="blob" style="width:280px;height:280px;top:-80px;inset-inline-end:-80px"></div>
        <div class="blob" style="width:180px;height:180px;bottom:-50px;inset-inline-start:-40px;animation-delay:2s"></div>
        <div style="position:relative;z-index:1">
          <div class="row" style="margin-bottom:24px">
            <div class="brand-logo" style="width:52px;height:52px;border-radius:16px">${icon('bookOpen')}</div>
            <div><strong style="font-size:1.4rem">${t('brand')}</strong><div class="small" style="opacity:.85">${t('brandSub')}</div></div>
          </div>
          <h1>منصتك التفاعلية الذكية للمذاكرة والإتقان</h1>
          <p>شروحات تفصيلية موثّقة من مراجع Google Drive، أسئلة تفاعلية متنوعة، اختبارات شاملة، بطاقات تكرار متباعد، ولوحة تحكم لمتابعة تقدمك.</p>
          <div class="feat"><span>${icon('drive')}</span><div>محتوى 100% من مراجع الدفعة على Google Drive مع توثيق الصفحات</div></div>
          <div class="feat"><span>${icon('clipboard')}</span><div>أسئلة تفاعلية واختبارات محاكية مع تقارير نقاط القوة والضعف</div></div>
          <div class="feat"><span>${icon('repeat')}</span><div>نظام مراجعة ذكية بالبطاقات والتكرار المتباعد</div></div>
        </div>
      </div>

      <div class="auth-form-wrap">
        <form class="auth-form" id="auth-form" novalidate>
          <h2>${isReg ? t('register') : t('login')}</h2>
          <p class="muted small" style="margin:0">${auth.mode === 'cloud' ? t('cloudModeNote') : t('localModeNote')}</p>
          <div id="auth-err" class="form-error hidden"></div>

          ${isReg ? `<div class="field">
            <label for="a-name">${t('fullName')}</label>
            <input id="a-name" class="input" type="text" required autocomplete="name" placeholder="مثال: سارة الأحمد" />
          </div>` : ''}

          <div class="field">
            <label for="a-email">${t('email')}</label>
            <input id="a-email" class="input ltr" type="email" required autocomplete="email" placeholder="student@example.com" />
          </div>

          <div class="field">
            <label for="a-pw">${t('password')}</label>
            <input id="a-pw" class="input ltr" type="password" required autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="${isReg ? '8 أحرف على الأقل' : '••••••••'}" />
            ${isReg ? `<div class="pw-meter"><i id="pw-bar" style="width:0%"></i></div>` : ''}
          </div>

          <button class="btn btn-primary btn-lg btn-block" type="submit" id="a-sub">${isReg ? t('register') : t('login')}</button>

          <button type="button" class="btn btn-ghost btn-block" id="a-toggle">${isReg ? t('haveAccount') : t('noAccount')}</button>

          <div style="text-align:center;padding-top:6px;border-top:1px solid var(--border)">
            <button type="button" class="btn btn-soft btn-sm" id="a-guest">${icon('sparkles')} دخول سريع كطالب تجريبي (حفظ محلي)</button>
          </div>
        </form>
      </div>
    </div>`;

    const form = root.querySelector('#auth-form');
    const errEl = root.querySelector('#auth-err');
    const showErr = (m) => { errEl.textContent = m; errEl.classList.remove('hidden'); };

    if (isReg) {
      const pw = root.querySelector('#a-pw');
      const bar = root.querySelector('#pw-bar');
      const cols = ['#ef4444', '#f59e0b', '#eab308', '#10b981'];
      pw.addEventListener('input', () => {
        const s = passwordStrength(pw.value);
        bar.style.width = `${s * 25}%`;
        bar.style.background = cols[Math.max(0, s - 1)] || cols[0];
      });
    }

    root.querySelector('#a-toggle').addEventListener('click', () => { mode = isReg ? 'login' : 'register'; draw(); });

    root.querySelector('#a-guest').addEventListener('click', async () => {
      try {
        let user;
        try { user = await auth.login('student48@local.study', 'Batch48Study!'); }
        catch { user = await auth.register('طالب دفعة 48', 'student48@local.study', 'Batch48Study!'); }
        onSignedIn(user);
      } catch (e) { showErr('تعذر الدخول السريع: ' + esc(e.message)); }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errEl.classList.add('hidden');
      const email = root.querySelector('#a-email').value;
      const pw = root.querySelector('#a-pw').value;
      const btn = root.querySelector('#a-sub');
      btn.disabled = true;
      try {
        const user = isReg
          ? await auth.register(root.querySelector('#a-name').value, email, pw)
          : await auth.login(email, pw);
        onSignedIn(user);
      } catch (err) {
        const msgs = {
          'invalid-name': 'الرجاء إدخال اسم لا يقل عن حرفين.',
          'invalid-email': 'الرجاء إدخال بريد إلكتروني صحيح.',
          'invalid-password': 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.',
          exists: 'هذا البريد الإلكتروني مسجل بالفعل. جرب تسجيل الدخول.',
          credentials: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
          network: 'تعذر الاتصال بالخادم. تحقق من الإنترنت.',
        };
        showErr(msgs[err.code] || 'حدث خطأ غير متوقع.');
        btn.disabled = false;
      }
    });
  }
  draw();
}
