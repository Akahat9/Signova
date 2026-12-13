import { classifyMetricRating, startWebVitalsMonitor } from './webVitalsMonitor';

describe('webVitalsMonitor', () => {
  test('classifies LCP, CLS, and FID ratings according to Core Web Vitals thresholds', () => {
    expect(classifyMetricRating('LCP', 2100)).toBe('good');
    expect(classifyMetricRating('LCP', 3200)).toBe('needs-improvement');
    expect(classifyMetricRating('LCP', 4500)).toBe('poor');

    expect(classifyMetricRating('CLS', 0.05)).toBe('good');
    expect(classifyMetricRating('CLS', 0.15)).toBe('needs-improvement');
    expect(classifyMetricRating('CLS', 0.3)).toBe('poor');

    expect(classifyMetricRating('FID', 60)).toBe('good');
    expect(classifyMetricRating('FID', 180)).toBe('needs-improvement');
    expect(classifyMetricRating('FID', 350)).toBe('poor');
  });

  test('returns a safe cleanup function when PerformanceObserver is unavailable', () => {
    const cleanup = startWebVitalsMonitor(() => {});
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
  });
});
