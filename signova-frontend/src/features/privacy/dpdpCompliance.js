import { useEffect, useState } from 'react';

export const DPDP_CONSENT_STORAGE_KEY = 'signova-dpdp-consent-v1';
export const DPDP_POLICY_VERSION = '2026-12-v1';
const DPDP_CONSENT_EVENT = 'signova-dpdp-consent-updated';

export const GRIEVANCE_OFFICER = Object.freeze({
  role: 'Grievance & Data Protection Officer (DPDP Act 2023)',
  organization: 'Signova',
  email: 'privacy@signova.app',
  responseWindowDays: 7,
});

export function createDefaultDpdpConsent() {
  return {
    recorded: false,
    policyVersion: DPDP_POLICY_VERSION,
    consentedAt: null,
    purposes: {
      essential: true,
      cameraProcessing: true,
      voiceProcessing: true,
      analytics: true,
      aiDatasetContribution: false,
    },
  };
}

export function loadDpdpConsent() {
  if (typeof window === 'undefined') return createDefaultDpdpConsent();
  try {
    const raw = window.localStorage.getItem(DPDP_CONSENT_STORAGE_KEY);
    if (!raw) return createDefaultDpdpConsent();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createDefaultDpdpConsent();
    return {
      ...createDefaultDpdpConsent(),
      ...parsed,
      purposes: {
        ...createDefaultDpdpConsent().purposes,
        ...(parsed.purposes && typeof parsed.purposes === 'object' ? parsed.purposes : {}),
        essential: true,
      },
    };
  } catch {
    return createDefaultDpdpConsent();
  }
}

export function saveDpdpConsent(purposeOverrides = {}) {
  const current = loadDpdpConsent();
  const next = {
    recorded: true,
    policyVersion: DPDP_POLICY_VERSION,
    consentedAt: new Date().toISOString(),
    purposes: {
      ...current.purposes,
      ...purposeOverrides,
      essential: true,
    },
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DPDP_CONSENT_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(DPDP_CONSENT_EVENT, { detail: next }));
    } catch {
      // Safe no-op if storage is restricted.
    }
  }
  return next;
}

export function useDpdpConsent() {
  const [consent, setConsent] = useState(loadDpdpConsent);

  useEffect(() => {
    const onUpdate = (event) => {
      if (event?.detail) setConsent(event.detail);
      else setConsent(loadDpdpConsent());
    };
    window.addEventListener(DPDP_CONSENT_EVENT, onUpdate);
    window.addEventListener('storage', onUpdate);
    return () => {
      window.removeEventListener(DPDP_CONSENT_EVENT, onUpdate);
      window.removeEventListener('storage', onUpdate);
    };
  }, []);

  return consent;
}

export function buildDpdpDataExport({ account = {}, learningAnalytics = {}, consent = loadDpdpConsent() } = {}) {
  return {
    exportedAt: new Date().toISOString(),
    complianceFramework: 'Digital Personal Data Protection Act, 2023 (India)',
    policyVersion: DPDP_POLICY_VERSION,
    grievanceOfficer: GRIEVANCE_OFFICER,
    accountSummary: {
      name: account.name || '',
      username: account.username || '',
      email: account.email || '',
      proStatus: account.proStatus || 'free',
    },
    consent,
    learningAnalytics,
  };
}
