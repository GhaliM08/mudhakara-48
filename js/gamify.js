// Gamification: XP, levels, streaks, SM-2 spaced repetition, badges, study timer.
import { store, today } from './store.js';

export const BADGES = [
  { id: 'first_lesson', icon: '🎓', titleAr: 'الخطوة الأولى', titleEn: 'First Step', descAr: 'أكملت أول درس بنجاح', descEn: 'Completed your first lesson', check: (d) => completedCount(d) >= 1 },
  { id: 'five_lessons', icon: '📚', titleAr: 'طالب مجتهد', titleEn: 'Dedicated Learner', descAr: 'أكملت 5 دروس', descEn: 'Completed 5 lessons', check: (d) => completedCount(d) >= 5 },
  { id: 'fifteen_lessons', icon: '🏅', titleAr: 'متفوق الدفعة', titleEn: 'Batch Achiever', descAr: 'أكملت 15 درساً', descEn: 'Completed 15 lessons', check: (d) => completedCount(d) >= 15 },
  { id: 'first_quiz', icon: '✅', titleAr: 'أول اختبار', titleEn: 'First Quiz', descAr: 'أنهيت أول اختبار تفاعلي', descEn: 'Finished your first quiz', check: (d) => (d.attempts || []).length >= 1 },
  { id: 'perfect_score', icon: '🌟', titleAr: 'العلامة الكاملة', titleEn: 'Perfect Score', descAr: 'حققت 100% في اختبار (5 أسئلة على الأقل)', descEn: 'Scored 100% on a quiz (5+ questions)', check: (d) => (d.attempts || []).some((a) => a.total >= 5 && a.correct === a.total) },
  { id: 'streak_3', icon: '🔥', titleAr: 'سلسلة 3 أيام', titleEn: '3-Day Streak', descAr: 'ذاكرت 3 أيام متتالية', descEn: 'Studied 3 days in a row', check: (d) => (d.streak?.best || 0) >= 3 },
  { id: 'streak_7', icon: '⚡', titleAr: 'أسبوع كامل', titleEn: 'Full Week', descAr: 'ذاكرت 7 أيام متتالية', descEn: 'Studied 7 days in a row', check: (d) => (d.streak?.best || 0) >= 7 },
  { id: 'note_taker', icon: '📝', titleAr: 'مدوّن محترف', titleEn: 'Note Taker', descAr: 'كتبت 3 ملاحظات دراسية', descEn: 'Wrote 3 study notes', check: (d) => (d.notes || []).length >= 3 },
  { id: 'flashcard_pro', icon: '🧠', titleAr: 'ذاكرة حديدية', titleEn: 'Sharp Memory', descAr: 'راجعت 20 بطاقة تعليمية', descEn: 'Reviewed 20 flashcards', check: (d) => Object.values(d.srs || {}).reduce((s, c) => s + (c.reps || 0), 0) >= 20 },
  { id: 'xp_500', icon: '💎', titleAr: 'جامع النقاط', titleEn: 'XP Collector', descAr: 'جمعت 500 نقطة XP', descEn: 'Earned 500 XP', check: (d) => (d.xp || 0) >= 500 },
];

export const completedCount = (d) => Object.values(d.progress || {}).filter((p) => p.completed).length;

export function levelOf(xp = 0) {
  // Progressive XP curve: Lv1=0, Lv2=100, Lv3=250, Lv4=450, ...
  let level = 1;
  let needed = 100;
  let rem = xp;
  while (rem >= needed) {
    rem -= needed;
    level++;
    needed = Math.round(needed * 1.35 / 10) * 10;
  }
  return { level, current: rem, needed, pct: Math.min(100, Math.round((rem / needed) * 100)) };
}

export function touchStreak(data) {
  const t = today();
  if (data.streak.last === t) return;
  const yesterday = today(new Date(Date.now() - 86400000));
  if (data.streak.last === yesterday) data.streak.current = (data.streak.current || 0) + 1;
  else data.streak.current = 1;
  data.streak.last = t;
  if (data.streak.current > (data.streak.best || 0)) data.streak.best = data.streak.current;
}

let badgeHandler = null;
export function onBadgeEarned(fn) { badgeHandler = fn; }

export function awardXP(amount, reason = '') {
  if (!amount) return [];
  const newlyEarned = [];
  store.update((d) => {
    touchStreak(d);
    d.xp = (d.xp || 0) + amount;
    const day = (d.activity[today()] ||= { minutes: 0, xp: 0, lessons: 0, questions: 0, correct: 0 });
    day.xp = (day.xp || 0) + amount;
    d.xpLog = [{ t: Date.now(), amount, reason }, ...(d.xpLog || [])].slice(0, 60);
    for (const b of BADGES) {
      if (!d.badges[b.id] && b.check(d)) {
        d.badges[b.id] = new Date().toISOString();
        newlyEarned.push(b);
      }
    }
  }, 'xp');
  if (newlyEarned.length && badgeHandler) newlyEarned.forEach((b) => badgeHandler(b));
  return newlyEarned;
}

export function checkBadges() {
  const newlyEarned = [];
  store.update((d) => {
    for (const b of BADGES) {
      if (!d.badges[b.id] && b.check(d)) {
        d.badges[b.id] = new Date().toISOString();
        newlyEarned.push(b);
      }
    }
  }, 'badges');
  if (newlyEarned.length && badgeHandler) newlyEarned.forEach((b) => badgeHandler(b));
  return newlyEarned;
}

/** SM-2 Spaced Repetition grading: quality ∈ 0 (again), 2 (hard), 3 (good), 5 (easy). */
export function gradeCard(cardId, quality) {
  store.update((d) => {
    touchStreak(d);
    const prev = d.srs[cardId] || { ease: 2.5, ivl: 0, reps: 0, lapses: 0 };
    let { ease, ivl, reps, lapses } = prev;
    if (quality < 2) {
      reps = 0;
      ivl = 0; // due immediately / today
      lapses = (lapses || 0) + 1;
    } else {
      if (reps === 0) ivl = quality === 5 ? 4 : quality === 3 ? 1 : 1;
      else if (reps === 1) ivl = quality === 5 ? 6 : quality === 3 ? 3 : 2;
      else ivl = Math.round(ivl * ease * (quality === 5 ? 1.25 : quality === 2 ? 0.8 : 1));
      reps++;
    }
    ease = Math.max(1.3, +(ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))).toFixed(2));
    const dueDate = new Date(Date.now() + ivl * 86400000);
    d.srs[cardId] = { ease, ivl, reps, lapses, due: today(dueDate), last: today() };
  }, 'srs');
  awardXP(3, 'مراجعة بطاقة');
}

export function previewIntervals(card) {
  const prev = card || { ease: 2.5, ivl: 0, reps: 0 };
  const calc = (q) => {
    if (q < 2) return 'الآن';
    if (prev.reps === 0) return q === 5 ? '4 أيام' : '1 يوم';
    if (prev.reps === 1) return q === 5 ? '6 أيام' : q === 3 ? '3 أيام' : '2 يوم';
    const d = Math.round(prev.ivl * prev.ease * (q === 5 ? 1.25 : q === 2 ? 0.8 : 1));
    return d >= 30 ? `${Math.round(d / 30)} شهر` : `${d} يوم`;
  };
  return { again: calc(0), hard: calc(2), good: calc(3), easy: calc(5) };
}

/** Background study-time ticker (1 minute ticks while tab is visible). */
let timerHandle = null;
export function startStudyTimer(getActiveLessonKey) {
  if (timerHandle) return;
  timerHandle = setInterval(() => {
    if (document.visibilityState !== 'visible' || !store.user) return;
    store.update((d) => {
      touchStreak(d);
      const day = (d.activity[today()] ||= { minutes: 0, xp: 0, lessons: 0, questions: 0, correct: 0 });
      day.minutes = (day.minutes || 0) + 1;
      const lk = getActiveLessonKey?.();
      if (lk) {
        const p = (d.progress[lk] ||= { completed: false, read: [], time: 0 });
        p.time = (p.time || 0) + 1;
      }
    }, 'tick');
  }, 60000);
}
