import { describe, expectTypeOf, it } from 'vitest';
import { Tree } from '@/addons/signal/tree.js';

describe('Tree', () => {
  describe('get()', () => {
    it('returns a nullable tree for string indexes', () => {
      expectTypeOf(
        Tree.from({ foo: 123 } as Record<string, number>).get('foo'),
      ).toEqualTypeOf<Tree<number | undefined>>();
    });

    it('returns a nullable tree for array indexes', () => {
      expectTypeOf(Tree.from([123]).get(0)).toEqualTypeOf<
        Tree<number | undefined>
      >();
    });

    it('returns a tree for array length', () => {
      expectTypeOf(Tree.from([123]).get('length')).toEqualTypeOf<
        Tree<number>
      >();
    });

    it('returns a optional tree for nullable values', () => {
      expectTypeOf(
        Tree.from<{ value: number } | null>({ value: 123 }).get('value'),
      ).toEqualTypeOf<Tree<number> | undefined>();
    });

    it('returns a never tree for undefined keys', () => {
      expectTypeOf(Tree.from({}).get('noKey')).toEqualTypeOf<Tree<never>>();
    });

    it('returns an undefined when the value is primitive', () => {
      expectTypeOf(Tree.from(null).get('noKey')).toEqualTypeOf<undefined>();
    });
  });
});
