export function classifyMetricRating(name, value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return 'unknown';
  if (name === 'LCP') return numeric <= 2500 ? 'good' : numeric <= 4000 ? 'needs-improvement' : 'poor';
  if (name === 'CLS') return numeric <= 0.1 ? 'good' : numeric <= 0.25 ? 'needs-improvement' : 'poor';
  if (name === 'FID') return numeric <= 100 ? 'good' : numeric <= 300 ? 'needs-improvement' : 'poor';
  return 'unknown';
}

export function startWebVitalsMonitor(onReport) {
  if (typeof window === 'undefined' || typeof window.PerformanceObserver !== 'function') {
    return () => {};
  }
  const observers = [];
  const report = (name, value) => {
    const metric = {
      name,
      value: Number(Number(value).toFixed(name === 'CLS' ? 4 : 1)),
      rating: classifyMetricRating(name, value),
      timestamp: Date.now(),
    };
    if (typeof onReport === 'function') onReport(metric);
  };

  try {
    const lcpObserver = new window.PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last?.startTime) report('LCP', last.startTime);
    });
    lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
    observers.push(lcpObserver);
  } catch {
    // Browser may not support LCP observer.
  }

  try {
    let clsScore = 0;
    const clsObserver = new window.PerformanceObserver((list) => {
      list.getEntries().forEach((entry) => {
        if (!entry.hadRecentInput) clsScore += entry.value || 0;
      });
      report('CLS', clsScore);
    });
    clsObserver.observe({ type: 'layout-shift', buffered: true });
    observers.push(clsObserver);
  } catch {
    // Browser may not support CLS observer.
  }

  try {
    const fidObserver = new window.PerformanceObserver((list) => {
      const entry = list.getEntries()[0];
      if (entry) report('FID', entry.processingStart - entry.startTime);
    });
    fidObserver.observe({ type: 'first-input', buffered: true });
    observers.push(fidObserver);
  } catch {
    // Browser may not support FID observer.
  }

  return () => {
    observers.forEach((observer) => {
      try {
        observer.disconnect();
      } catch {}
    });
  };
}
