import { expandQueryTerms, rankAndFilterItems } from './smartSearch';

describe('smartSearch', () => {
  test('expands Hindi and English sign aliases', () => {
    const terms = expandQueryTerms('namaste');
    expect(terms).toContain('namaste');
    expect(terms).toContain('hello');
  });

  test('ranks exact match above prefix and substring matches', () => {
    const items = [
      { title: 'Say hello loudly', tag: 'sentence' },
      { title: 'Hello world', tag: 'phrase' },
      { title: 'Hello', tag: 'word' },
    ];
    const results = rankAndFilterItems(items, 'hello', (item) => [item.title, item.tag]);
    expect(results.map((r) => r.title)).toEqual([
      'Hello',
      'Hello world',
      'Say hello loudly',
    ]);
  });

  test('matches synonym queries like madad -> help', () => {
    const items = [
      { title: 'Water', hint: 'Drink water' },
      { title: 'Help', hint: 'Ask for assistance' },
    ];
    const results = rankAndFilterItems(items, 'madad', (item) => [item.title, item.hint]);
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Help');
  });
});
