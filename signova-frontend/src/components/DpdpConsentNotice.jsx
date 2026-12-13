import React, { useState } from 'react';
import { GRIEVANCE_OFFICER, saveDpdpConsent, useDpdpConsent } from '../features/privacy/dpdpCompliance';

export default function DpdpConsentNotice() {
  const consent = useDpdpConsent();
  const [expanded, setExpanded] = useState(false);
  const [aiOptIn, setAiOptIn] = useState(false);

  if (consent.recorded) return null;

  return (
    <aside
      role="dialog"
      aria-label="DPDP Act 2023 privacy consent"
      style={{
        position: 'fixed',
        right: '18px',
        bottom: '18px',
        zIndex: 9990,
        maxWidth: '390px',
        padding: '14px 16px',
        borderRadius: '16px',
        background: 'rgba(255,255,255,0.97)',
        border: '1px solid rgba(37,99,235,0.18)',
        boxShadow: '0 14px 36px rgba(15,23,42,0.14)',
        color: '#0f172a',
        fontSize: '12.5px',
        lineHeight: 1.45,
        backdropFilter: 'blur(12px)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px' }}>
        <strong style={{ fontSize: '13px', color: '#1e293b' }}>Privacy &amp; DPDP Act 2023</strong>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          style={{ border: 0, background: 'transparent', color: '#2563eb', fontWeight: 700, cursor: 'pointer', fontSize: '12px' }}
        >
          {expanded ? 'Hide details' : 'Customize'}
        </button>
      </div>
      <p style={{ margin: '0 0 10px', color: '#475569' }}>
        Signova processes camera/mic on-device for live sign translation. Optional AI dataset sharing stays off unless you opt in.
      </p>
      {expanded && (
        <div style={{ marginBottom: '10px', padding: '10px', borderRadius: '10px', background: '#f8fafc', display: 'grid', gap: '6px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
            <input type="checkbox" checked={aiOptIn} onChange={(e) => setAiOptIn(e.target.checked)} />
            <span>Allow anonymized sign data to help improve Signova AI</span>
          </label>
          <small style={{ color: '#64748b' }}>
            {GRIEVANCE_OFFICER.role}: {GRIEVANCE_OFFICER.email} (response within {GRIEVANCE_OFFICER.responseWindowDays} days)
          </small>
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
        <button
          type="button"
          onClick={() => saveDpdpConsent({ aiDatasetContribution: false })}
          style={{
            padding: '7px 12px',
            borderRadius: '10px',
            border: '1px solid rgba(148,163,184,0.4)',
            background: '#ffffff',
            color: '#1e293b',
            fontWeight: 700,
            fontSize: '12px',
            cursor: 'pointer',
          }}
        >
          Essential Only
        </button>
        <button
          type="button"
          onClick={() => saveDpdpConsent({ aiDatasetContribution: aiOptIn })}
          style={{
            padding: '7px 14px',
            borderRadius: '10px',
            border: 0,
            background: '#2563eb',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '12px',
            cursor: 'pointer',
          }}
        >
          Save Preferences
        </button>
      </div>
    </aside>
  );
}
