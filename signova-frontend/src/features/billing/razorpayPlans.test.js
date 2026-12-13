import {
  buildRazorpayCheckoutOptions,
  calculateGstBreakdown,
  formatInr,
  SIGNOVA_INR_PLANS,
} from './razorpayPlans';

describe('razorpayPlans', () => {
  test('defines INR plans with exact paise amounts', () => {
    const pro = SIGNOVA_INR_PLANS.find((p) => p.id === 'pro_monthly');
    expect(pro.amountInr).toBe(199);
    expect(pro.amountPaise).toBe(19900);
    expect(formatInr(1990)).toBe('₹1,990');
  });

  test('computes GST-inclusive breakdown accurately', () => {
    const breakdown = calculateGstBreakdown(118, 0.18);
    expect(breakdown.baseInr).toBe(100);
    expect(breakdown.gstInr).toBe(18);
    expect(breakdown.totalInr).toBe(118);
  });

  test('requires server-verified orderId and public key before checkout', () => {
    expect(() => buildRazorpayCheckoutOptions({
      planId: 'pro_monthly',
      keyId: 'rzp_test_123',
      orderId: '',
    })).toThrow('order ID is required');

    const opts = buildRazorpayCheckoutOptions({
      planId: 'student_monthly',
      keyId: 'rzp_test_123',
      orderId: 'order_abc123',
      customer: { name: 'Akshat', email: 'test@signova.app' },
    });
    expect(opts.currency).toBe('INR');
    expect(opts.amount).toBe(9900);
    expect(opts.order_id).toBe('order_abc123');
  });
});
