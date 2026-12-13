export const SIGNOVA_INR_PLANS = Object.freeze([
  {
    id: 'free',
    name: 'Free Plan',
    badge: 'STARTER',
    amountInr: 0,
    amountPaise: 0,
    interval: 'forever',
    description: 'Core sign messaging, library books, and community access.',
  },
  {
    id: 'student_monthly',
    name: 'Student Pro',
    badge: 'VERIFIED STUDENT',
    amountInr: 99,
    amountPaise: 9900,
    interval: 'month',
    description: 'Full 3D coach, Indian language TTS, and verified student perks.',
  },
  {
    id: 'pro_monthly',
    name: 'Signova Pro',
    badge: 'POPULAR',
    amountInr: 199,
    amountPaise: 19900,
    interval: 'month',
    description: 'Unlimited sign practice, priority TURN calls, and cloud analytics sync.',
  },
  {
    id: 'pro_annual',
    name: 'Signova Pro Annual',
    badge: 'SAVE 17%',
    amountInr: 1990,
    amountPaise: 199000,
    interval: 'year',
    description: 'Two months free with annual INR billing via UPI, Cards, or NetBanking.',
  },
]);

export function formatInr(amountInr = 0) {
  const safe = Math.max(0, Number(amountInr) || 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(safe);
  } catch {
    return `₹${Math.round(safe)}`;
  }
}

export function calculateGstBreakdown(amountInr = 0, gstRate = 0.18) {
  const gross = Math.max(0, Number(amountInr) || 0);
  if (gross === 0) return { baseInr: 0, gstInr: 0, totalInr: 0, gstRate };
  const base = Number((gross / (1 + gstRate)).toFixed(2));
  const gst = Number((gross - base).toFixed(2));
  return { baseInr: base, gstInr: gst, totalInr: gross, gstRate };
}

export function buildRazorpayCheckoutOptions({
  planId,
  orderId,
  keyId = typeof process !== 'undefined' ? process.env.REACT_APP_RAZORPAY_KEY_ID : '',
  customer = {},
  onHandler,
  onDismiss,
} = {}) {
  const plan = SIGNOVA_INR_PLANS.find((item) => item.id === planId);
  if (!plan || plan.amountPaise <= 0) {
    throw new Error('Select a valid paid INR subscription plan.');
  }
  if (!String(keyId || '').trim()) {
    throw new Error('Razorpay public key is not configured.');
  }
  if (!String(orderId || '').trim()) {
    throw new Error('A server-verified Razorpay order ID is required before checkout.');
  }

  return {
    key: String(keyId).trim(),
    amount: plan.amountPaise,
    currency: 'INR',
    name: 'Signova',
    description: `${plan.name} (${plan.interval})`,
    order_id: String(orderId).trim(),
    prefill: {
      name: String(customer.name || ''),
      email: String(customer.email || ''),
      contact: String(customer.phone || ''),
    },
    notes: {
      planId: plan.id,
      compliance: 'DPDP-2023-INR',
    },
    theme: { color: '#2563eb' },
    handler: typeof onHandler === 'function' ? onHandler : undefined,
    modal: typeof onDismiss === 'function' ? { ondismiss: onDismiss } : undefined,
  };
}
