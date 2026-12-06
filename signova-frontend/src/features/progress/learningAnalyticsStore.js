import { useEffect, useState } from 'react';

const ANALYTICS_STORAGE_KEY = 'signova-learning-analytics-v1';
const ANALYTICS_EVENT = 'signova-learning-analytics-updated';

function getTodayKey() {
  try {
    return new Date().toISOString().slice(0, 10);
  } catch {
    return 'today';
  }
}

function createEmptyAnalytics() {
  return {
    dateKey: getTodayKey(),
    practiceSecondsToday: 0,
    signsPractisedToday: [],
    quizzesCompletedToday: 0,
    quizzesCorrectToday: 0,
    sessionsCount: 0,
    streakDays: 0,
    lastActiveDate: null,
    lastBookId: null,
    bookProgress: {},
    weeklyActivity: {},
  };
}

export function loadLearningAnalytics() {
  const today = getTodayKey();
  if (typeof window === 'undefined') return createEmptyAnalytics();
  try {
    const raw = window.localStorage.getItem(ANALYTICS_STORAGE_KEY);
    if (!raw) return createEmptyAnalytics();
    const parsed = JSON.parse(raw);
    const base = { ...createEmptyAnalytics(), ...(parsed && typeof parsed === 'object' ? parsed : {}) };
    if (base.dateKey !== today) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const keepStreak = base.lastActiveDate === yesterday || base.lastActiveDate === today;
      return {
        ...base,
        dateKey: today,
        practiceSecondsToday: 0,
        signsPractisedToday: [],
        quizzesCompletedToday: 0,
        quizzesCorrectToday: 0,
        streakDays: keepStreak ? Number(base.streakDays || 0) : 0,
      };
    }
    return base;
  } catch {
    return createEmptyAnalytics();
  }
}

function saveLearningAnalytics(nextState) {
  if (typeof window === 'undefined') return nextState;
  try {
    window.localStorage.setItem(ANALYTICS_STORAGE_KEY, JSON.stringify(nextState));
    window.dispatchEvent(new CustomEvent(ANALYTICS_EVENT, { detail: nextState }));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
  return nextState;
}

function updateAnalytics(updater) {
  const current = loadLearningAnalytics();
  const next = updater(current);
  return saveLearningAnalytics(next);
}

export function recordPracticeSeconds(seconds = 5) {
  const delta = Math.max(1, Math.round(Number(seconds) || 0));
  const today = getTodayKey();
  return updateAnalytics((curr) => {
    const nextSeconds = Number(curr.practiceSecondsToday || 0) + delta;
    const isNewDay = curr.lastActiveDate !== today;
    const nextWeekly = { ...(curr.weeklyActivity || {}) };
    nextWeekly[today] = (Number(nextWeekly[today]) || 0) + delta;
    return {
      ...curr,
      dateKey: today,
      practiceSecondsToday: nextSeconds,
      lastActiveDate: today,
      sessionsCount: isNewDay ? Number(curr.sessionsCount || 0) + 1 : Math.max(1, Number(curr.sessionsCount || 1)),
      streakDays: isNewDay ? Number(curr.streakDays || 0) + 1 : Math.max(1, Number(curr.streakDays || 1)),
      weeklyActivity: nextWeekly,
    };
  });
}

export function recordSignPractised(label) {
  const clean = String(label || '').trim();
  if (!clean) return loadLearningAnalytics();
  const today = getTodayKey();
  return updateAnalytics((curr) => {
    const existing = Array.isArray(curr.signsPractisedToday) ? curr.signsPractisedToday : [];
    const normalized = clean.toLowerCase();
    const alreadyHas = existing.some((item) => String(item).toLowerCase() === normalized);
    const nextSigns = alreadyHas ? existing : [...existing, clean];
    const isNewDay = curr.lastActiveDate !== today;
    return {
      ...curr,
      dateKey: today,
      signsPractisedToday: nextSigns,
      lastActiveDate: today,
      sessionsCount: isNewDay ? Number(curr.sessionsCount || 0) + 1 : Math.max(1, Number(curr.sessionsCount || 1)),
      streakDays: isNewDay ? Number(curr.streakDays || 0) + 1 : Math.max(1, Number(curr.streakDays || 1)),
    };
  });
}

export function recordQuizAttempt(isCorrect) {
  const today = getTodayKey();
  return updateAnalytics((curr) => ({
    ...curr,
    dateKey: today,
    quizzesCompletedToday: Number(curr.quizzesCompletedToday || 0) + 1,
    quizzesCorrectToday: Number(curr.quizzesCorrectToday || 0) + (isCorrect ? 1 : 0),
    lastActiveDate: today,
  }));
}

export function recordBookPageView(bookId, pageIndex, totalPages, signLabel) {
  if (!bookId) return loadLearningAnalytics();
  const safeTotal = Math.max(1, Number(totalPages) || 1);
  const safePage = Math.min(safeTotal - 1, Math.max(0, Number(pageIndex) || 0));
  const today = getTodayKey();
  return updateAnalytics((curr) => {
    const prevBook = curr.bookProgress?.[bookId] || { maxPageReached: 0, lastPage: 0, totalPages: safeTotal, completed: false };
    const maxPageReached = Math.max(Number(prevBook.maxPageReached || 0), safePage);
    const completed = prevBook.completed || maxPageReached >= safeTotal - 1;
    const isNewDay = curr.lastActiveDate !== today;
    return {
      ...curr,
      dateKey: today,
      lastActiveDate: today,
      lastBookId: bookId,
      sessionsCount: isNewDay ? Number(curr.sessionsCount || 0) + 1 : Math.max(1, Number(curr.sessionsCount || 1)),
      streakDays: isNewDay ? Number(curr.streakDays || 0) + 1 : Math.max(1, Number(curr.streakDays || 1)),
      bookProgress: {
        ...(curr.bookProgress || {}),
        [bookId]: {
          lastPage: safePage,
          maxPageReached,
          totalPages: safeTotal,
          completed,
          lastSign: String(signLabel || prevBook.lastSign || ''),
          updatedAt: Date.now(),
        },
      },
    };
  });
}

export function useLearningAnalytics() {
  const [analytics, setAnalytics] = useState(loadLearningAnalytics);

  useEffect(() => {
    const sync = () => setAnalytics(loadLearningAnalytics());
    const onCustom = (event) => {
      if (event?.detail) setAnalytics(event.detail);
      else sync();
    };
    window.addEventListener(ANALYTICS_EVENT, onCustom);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(ANALYTICS_EVENT, onCustom);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return analytics;
}

export function getLibraryAnalytics(libraryBooks = [], analytics = createEmptyAnalytics()) {
  const books = Array.isArray(libraryBooks) ? libraryBooks : [];
  const bookProgress = analytics?.bookProgress || {};
  let totalPagesAll = 0;
  let totalReadAll = 0;
  let booksCompletedCount = 0;

  books.forEach((book) => {
    const total = Math.max(1, book?.pages?.length || 1);
    totalPagesAll += total;
    const entry = bookProgress[book.id];
    if (entry) {
      const pagesRead = Math.min(total, Number(entry.maxPageReached || 0) + 1);
      totalReadAll += pagesRead;
      if (entry.completed || pagesRead >= total) {
        booksCompletedCount += 1;
      }
    }
  });

  const overallPercent = totalPagesAll > 0 ? Math.min(100, Math.round((totalReadAll / totalPagesAll) * 100)) : 0;
  const targetBookId = analytics?.lastBookId && books.some((b) => b.id === analytics.lastBookId)
    ? analytics.lastBookId
    : books[0]?.id || 'letters';
  const activeBook = books.find((b) => b.id === targetBookId) || books[0] || null;
  const activeEntry = activeBook ? bookProgress[activeBook.id] : null;
  const activeTotal = Math.max(1, activeBook?.pages?.length || 1);
  const currentLessonNumber = activeEntry ? Math.min(activeTotal, Number(activeEntry.lastPage || 0) + 1) : 0;
  const continuePercent = activeEntry
    ? Math.min(100, Math.round(((Math.min(activeTotal, Number(activeEntry.maxPageReached || 0) + 1)) / activeTotal) * 100))
    : 0;

  return {
    overallPercent,
    booksCompletedCount,
    totalBooksCount: books.length || 3,
    activeBook,
    currentLessonNumber,
    currentLessonSign: activeEntry?.lastSign || activeBook?.pages?.[0]?.sign || '',
    continuePercent,
    hasStarted: totalReadAll > 0,
  };
}

export function getLearnTodayAnalytics(analytics = createEmptyAnalytics(), appProgressStats = {}, dailyGoal = 5) {
  const signsToday = Array.isArray(analytics?.signsPractisedToday) ? analytics.signsPractisedToday.length : 0;
  const liveDetected = Number(appProgressStats?.uniqueDetected || 0);
  const totalSignsLearned = signsToday + liveDetected;
  const rawSeconds = Number(analytics?.practiceSecondsToday || 0) + (Number(appProgressStats?.practiceMinutes || 0) * 60);
  const minutesPracticed = Math.floor(rawSeconds / 60);
  const goalTarget = Math.max(1, Number(dailyGoal) || 5);
  const dailyPercent = Math.min(100, Math.round((totalSignsLearned / goalTarget) * 100));
  const quizzesTotal = Number(analytics?.quizzesCompletedToday || 0);
  const quizzesCorrect = Number(analytics?.quizzesCorrectToday || 0);
  const quizAccuracy = quizzesTotal > 0 ? Math.round((quizzesCorrect / quizzesTotal) * 100) : null;

  return {
    totalSignsLearned,
    minutesPracticed,
    practiceSeconds: rawSeconds,
    dailyPercent,
    streakDays: Number(analytics?.streakDays || 0),
    quizAccuracy,
  };
}
