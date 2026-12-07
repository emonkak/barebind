import { describe, expectTypeOf, it } from 'vitest';
import { Slice } from '@/signal/slice.js';

describe('Slice', () => {
  describe('get()', () => {
    it('returns a nullable tree for string indexes', () => {
      expectTypeOf(
        Slice.from({ foo: 123 } as Record<string, number>).get('foo'),
      ).toEqualTypeOf<Slice<number | undefined>>();
    });

    it('returns a nullable tree for array indexes', () => {
      expectTypeOf(Slice.from([123]).get(0)).toEqualTypeOf<
        Slice<number | undefined>
      >();
    });

    it('returns a tree for array length', () => {
      expectTypeOf(Slice.from([123]).get('length')).toEqualTypeOf<
        Slice<number>
      >();
    });

    it('returns a optional tree for nullable values', () => {
      expectTypeOf(
        Slice.from<{ value: number } | null>({ value: 123 }).get('value'),
      ).toEqualTypeOf<Slice<number> | undefined>();
    });

    it('returns a never tree for undefined keys', () => {
      expectTypeOf(Slice.from({}).get('noKey' as string)).toEqualTypeOf<
        Slice<unknown>
      >();
    });

    it('returns an undefined when the value is primitive', () => {
      expectTypeOf(Slice.from(null).get('noKey')).toEqualTypeOf<undefined>();
    });
  });
});
