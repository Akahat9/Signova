import {
  buildDpdpDataExport,
  DPDP_POLICY_VERSION,
  GRIEVANCE_OFFICER,
  loadDpdpConsent,
  saveDpdpConsent,
} from './dpdpCompliance';

describe('dpdpCompliance', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('defaults aiDatasetContribution opt-in to false and essential to true', () => {
    const initial = loadDpdpConsent();
    expect(initial.recorded).toBe(false);
    expect(initial.purposes.essential).toBe(true);
    expect(initial.purposes.aiDatasetContribution).toBe(false);
  });

  test('records granular consent while keeping essential enabled', () => {
    const saved = saveDpdpConsent({ essential: false, aiDatasetContribution: true });
    expect(saved.recorded).toBe(true);
    expect(saved.policyVersion).toBe(DPDP_POLICY_VERSION);
    expect(saved.purposes.essential).toBe(true);
    expect(saved.purposes.aiDatasetContribution).toBe(true);
    expect(loadDpdpConsent().recorded).toBe(true);
  });

  test('builds DPDP-compliant JSON data export with grievance officer info', () => {
    const exported = buildDpdpDataExport({ account: { name: 'Akshat' } });
    expect(exported.complianceFramework).toContain('Digital Personal Data Protection Act, 2023');
    expect(exported.grievanceOfficer.email).toBe(GRIEVANCE_OFFICER.email);
    expect(exported.accountSummary.name).toBe('Akshat');
  });
});
