import { useEffect, useState } from 'react';

const SYNONYM_MAP = {
  namaste: ['hello', 'hi', 'welcome', 'greet'],
  namaskar: ['hello', 'hi', 'welcome'],
  hello: ['hi', 'hey', 'namaste', 'greet'],
  shukriya: ['thank', 'thanks', 'thank you'],
  dhanyavaad: ['thank', 'thanks', 'thank you'],
  dhanyawad: ['thank', 'thanks', 'thank you'],
  thanks: ['thank', 'thank you', 'shukriya'],
  madad: ['help', 'assist', 'emergency'],
  bachao: ['help', 'emergency'],
  help: ['madad', 'assist', 'emergency'],
  paani: ['water', 'drink'],
  water: ['paani', 'drink'],
  khana: ['food', 'eat'],
  food: ['khana', 'eat'],
  ghar: ['home', 'house'],
  home: ['ghar', 'house'],
  haan: ['yes', 'ok', 'okay'],
  yes: ['haan', 'ok', 'okay'],
  nahi: ['no', 'stop'],
  no: ['nahi', 'stop'],
  maaf: ['sorry', 'excuse'],
  sorry: ['maaf', 'apology'],
  dost: ['friend'],
  friend: ['dost'],
  parivaar: ['family'],
  family: ['parivaar'],
  alvida: ['bye', 'goodbye'],
  bye: ['goodbye', 'alvida'],
};

export function useDebouncedValue(value, delayMs = 160) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, Math.max(0, Number(delayMs) || 0));
    return () => window.clearTimeout(timer);
  }, [delayMs, value]);

  return debounced;
}

export function expandQueryTerms(rawQuery) {
  const normalized = String(rawQuery || '').trim().toLowerCase();
  if (!normalized) return [];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const aliases = new Set([normalized]);

  if (SYNONYM_MAP[normalized]) {
    SYNONYM_MAP[normalized].forEach((term) => aliases.add(term));
  }
  tokens.forEach((token) => {
    if (SYNONYM_MAP[token]) {
      SYNONYM_MAP[token].forEach((term) => aliases.add(term));
    }
  });

  return Array.from(aliases);
}

function scoreFieldValue(fieldText, primaryQuery, aliasTerms) {
  const text = String(fieldText || '').trim().toLowerCase();
  if (!text) return 0;
  if (text === primaryQuery) return 100;
  if (text.startsWith(primaryQuery)) return 80;
  const words = text.split(/[\s,._-]+/);
  if (words.some((w) => w.startsWith(primaryQuery))) return 65;
  if (text.includes(primaryQuery)) return 45;

  for (let i = 0; i < aliasTerms.length; i += 1) {
    const alias = aliasTerms[i];
    if (alias === primaryQuery) continue;
    if (text === alias) return 38;
    if (text.startsWith(alias)) return 32;
    if (text.includes(alias)) return 24;
  }
  return 0;
}

export function rankAndFilterItems(items, rawQuery, getFields) {
  const list = Array.isArray(items) ? items : [];
  const primary = String(rawQuery || '').trim().toLowerCase();
  if (!primary) return list;

  const aliases = expandQueryTerms(primary);
  const scored = [];

  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    const fields = getFields(item) || [];
    let bestScore = 0;
    for (let f = 0; f < fields.length; f += 1) {
      const weightBoost = f === 0 ? 12 : 0;
      const base = scoreFieldValue(fields[f], primary, aliases);
      if (base > 0) {
        bestScore = Math.max(bestScore, base + weightBoost);
      }
    }
    if (bestScore > 0) {
      scored.push({ item, score: bestScore, index });
    }
  }

  scored.sort((a, b) => (b.score - a.score) || (a.index - b.index));
  return scored.map((entry) => entry.item);
}
