import { describe, expect, it } from 'vitest';
import { flattenPath } from '@/signal/signal.js';

describe('flattenPath()', () => {
  it('returns an empty array for null', () => {
    expect(flattenPath(null)).toStrictEqual([]);
  });

  it('returns a single key for a one-segment path', () => {
    expect(flattenPath({ head: 'foo', tail: null })).toStrictEqual(['foo']);
  });

  it('returns keys in order from head to tail', () => {
    const path = {
      head: 'nested',
      tail: { head: 'value', tail: null },
    };

    expect(flattenPath(path)).toStrictEqual(['nested', 'value']);
  });
});
