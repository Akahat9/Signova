import { TIER1_SPOKEN_LANGUAGES, translateSignText } from './nativeLanguages';

describe('nativeLanguages', () => {
  test('exposes Tier 1 Indian languages with valid BCP-47 locales', () => {
    const ids = TIER1_SPOKEN_LANGUAGES.map((l) => l.id);
    expect(ids).toEqual(['English', 'Hindi', 'Marathi', 'Bengali', 'Tamil', 'Telugu']);
    TIER1_SPOKEN_LANGUAGES.forEach((lang) => {
      expect(lang.locale).toMatch(/^[a-z]{2}-IN$/);
    });
  });

  test('translates core sign phrases into Tier 1 native languages and falls back cleanly', () => {
    expect(translateSignText('Hello', 'Hindi')).toContain('नमस्ते');
    expect(translateSignText('Help', 'Marathi')).toContain('मदत');
    expect(translateSignText('Thank You', 'Tamil')).toContain('நன்றி');
    expect(translateSignText('Hello', 'English')).toBe('Hello');
    expect(translateSignText('Custom Phrase', 'Hindi')).toBe('Custom Phrase');
  });
});
