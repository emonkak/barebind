import { describe, expectTypeOf, it } from 'vitest';
import { Cursor } from '@/addons/signal/cursor.js';

describe('Cursor', () => {
  describe('get()', () => {
    it('returns a nullable tree for string indexes', () => {
      expectTypeOf(
        Cursor.of({ foo: 123 } as Record<string, number>).get('foo'),
      ).toEqualTypeOf<Cursor<number | undefined>>();
    });

    it('returns a nullable tree for array indexes', () => {
      expectTypeOf(Cursor.of([123]).get(0)).toEqualTypeOf<
        Cursor<number | undefined>
      >();
    });

    it('returns a tree for array length', () => {
      expectTypeOf(Cursor.of([123]).get('length')).toEqualTypeOf<
        Cursor<number>
      >();
    });

    it('returns a optional tree for nullable values', () => {
      expectTypeOf(
        Cursor.of<{ value: number } | null>({ value: 123 }).get('value'),
      ).toEqualTypeOf<Cursor<number> | undefined>();
    });

    it('returns a never tree for undefined keys', () => {
      expectTypeOf(Cursor.of({}).get('noKey' as string)).toEqualTypeOf<
        Cursor<unknown>
      >();
    });

    it('returns an undefined when the value is primitive', () => {
      expectTypeOf(Cursor.of(null).get('noKey')).toEqualTypeOf<undefined>();
    });
  });
});
