import { describe, expect, it } from 'vitest';
import {
  bakeScaledRecipe,
  formatQuantity,
  parseStepSegments,
  scaleIngredientLine,
  unwrapStorageBackticks
} from '../scaler.ts';
import { parseRecipeMarkdown } from '../markdown.ts';
import { DEMO_SEEDS } from '../demoRecipes.ts';

describe('formatQuantity', () => {
  it('snaps culinary values to friendly kitchen fractions', () => {
    expect(formatQuantity(0.25, 'cup')).toBe('1/4');
    expect(formatQuantity(0.33, 'tsp')).toBe('1/3');
    expect(formatQuantity(0.5, 'cup')).toBe('1/2');
    expect(formatQuantity(0.67, 'cup')).toBe('2/3');
    expect(formatQuantity(0.75, 'cup')).toBe('3/4');
    expect(formatQuantity(1.5, 'tbsp')).toBe('1 1/2');
    expect(formatQuantity(2.25, 'cups')).toBe('2 1/4');
  });

  it('keeps metric quantities clean', () => {
    expect(formatQuantity(375, 'g')).toBe('375');
    expect(formatQuantity(1.5, 'kg')).toBe('1.5');
    expect(formatQuantity(125, 'ml')).toBe('125');
  });
});

describe('scaleIngredientLine', () => {
  it('scales numeric quantities, fractions, mixed numbers, and ranges', () => {
    expect(scaleIngredientLine('250 g paneer, cubed', 2, 3)).toEqual({
      text: '375 g paneer, cubed',
      scaled: true
    });
    expect(scaleIngredientLine('1/2 cup hung curd', 2, 4)).toEqual({
      text: '1 cup hung curd',
      scaled: true
    });
    expect(scaleIngredientLine('1 1/2 tbsp salted butter', 2, 1)).toEqual({
      text: '3/4 tbsp salted butter',
      scaled: true
    });
    expect(scaleIngredientLine('2-3 green chilies', 2, 4)).toEqual({
      text: '4-6 green chilies',
      scaled: true
    });
  });

  it('preserves non-numeric lines untouched', () => {
    expect(scaleIngredientLine('Salt, to taste', 2, 6)).toEqual({
      text: 'Salt, to taste',
      scaled: false
    });
    expect(scaleIngredientLine('A pinch of saffron', 2, 6)).toEqual({
      text: 'A pinch of saffron',
      scaled: false
    });
  });
});

describe('parseStepSegments', () => {
  it('scales inline backtick quantities while protecting temperatures, pan sizes, and timers', () => {
    const step =
      'Preheat to `180°C`, melt `1.5 tbsp` butter in a `10-inch` pan, and sear for `6 min`.';
    const segments = parseStepSegments(step, 2, 4);

    expect(segments).toEqual([
      { type: 'text', text: 'Preheat to ' },
      { type: 'text', text: '180°C' },
      { type: 'text', text: ', melt ' },
      { type: 'quantity', original: '1.5 tbsp', scaled: '3 tbsp', isScaled: true },
      { type: 'text', text: ' butter in a ' },
      { type: 'text', text: '10-inch' },
      { type: 'text', text: ' pan, and sear for ' },
      { type: 'timer', raw: '6 min', label: '6 min', durationSeconds: 360 },
      { type: 'text', text: '.' }
    ]);
  });

  it('protects storage/calendar durations and duration ranges without affecting ingredients containing time words', () => {
    const storageSegments = parseStepSegments(
      'Serve with rice, or store in the refrigerator for up to `3 days`.',
      2,
      4
    );
    expect(storageSegments).toEqual([
      { type: 'text', text: 'Serve with rice, or store in the refrigerator for up to ' },
      { type: 'text', text: '3 days' },
      { type: 'text', text: '.' }
    ]);

    const rangeSegments = parseStepSegments(
      'Marinate for `2-3 days` (or `1 week` / `3 months` frozen), simmer `5-7 min` or `1-2 hours`, or `1 1/2 hours` max.',
      2,
      4
    );
    expect(rangeSegments).toEqual([
      { type: 'text', text: 'Marinate for ' },
      { type: 'text', text: '2-3 days' },
      { type: 'text', text: ' (or ' },
      { type: 'text', text: '1 week' },
      { type: 'text', text: ' / ' },
      { type: 'text', text: '3 months' },
      { type: 'text', text: ' frozen), simmer ' },
      { type: 'text', text: '5-7 min' },
      { type: 'text', text: ' or ' },
      { type: 'text', text: '1-2 hours' },
      { type: 'text', text: ', or ' },
      { type: 'text', text: '1 1/2 hours' },
      { type: 'text', text: ' max.' }
    ]);

    const ingredientSegments = parseStepSegments(
      'Add `2 tbsp triple sec` and `2 slices day-old bread`.',
      2,
      4
    );
    expect(ingredientSegments).toEqual([
      { type: 'text', text: 'Add ' },
      { type: 'quantity', original: '2 tbsp triple sec', scaled: '4 tbsp triple sec', isScaled: true },
      { type: 'text', text: ' and ' },
      { type: 'quantity', original: '2 slices day-old bread', scaled: '4 slices day-old bread', isScaled: true },
      { type: 'text', text: '.' }
    ]);
  });
});

describe('bakeScaledRecipe', () => {
  it('updates Base Servings, ingredients, and inline step quantities while preserving Personal Notes', () => {
    const recipe = parseRecipeMarkdown(DEMO_SEEDS[0].markdown);
    const baked = bakeScaledRecipe(recipe, 4);

    expect(baked.servings).toBe(4);
    expect(baked.ingredientGroups[0].items[0]).toBe('500 g paneer, cubed');
    expect(baked.ingredientGroups[0].items[3]).toBe('Salt, to taste');
    expect(baked.steps[1]).toContain('`3 tbsp`');
    expect(baked.steps[1]).toContain('`6 min`');
    expect(baked.steps[1]).toContain('`10-inch`');
    expect(baked.personalNotes).toBe(recipe.personalNotes);
  });

  it('preserves storage durations and duration ranges untouched when baking scaled recipes', () => {
    const recipe = parseRecipeMarkdown(DEMO_SEEDS[0].markdown);
    recipe.steps = [
      ...recipe.steps,
      'Simmer for `5-7 min`. Serve with rice, or store in the refrigerator for up to `3 days`.'
    ];
    const baked = bakeScaledRecipe(recipe, 4);

    expect(baked.steps[baked.steps.length - 1]).toBe(
      'Simmer for `5-7 min`. Serve with rice, or store in the refrigerator for up to `3 days`.'
    );
  });

  it('protects storage durations with trailing context and unwraps storage backticks', () => {
    const segments = parseStepSegments(
      'Keeps for `3 days in the refrigerator` or `up to 2 weeks` frozen.',
      2,
      6
    );
    expect(segments).toEqual([
      { type: 'text', text: 'Keeps for ' },
      { type: 'text', text: '3 days in the refrigerator' },
      { type: 'text', text: ' or ' },
      { type: 'text', text: 'up to 2 weeks' },
      { type: 'text', text: ' frozen.' }
    ]);

    expect(
      unwrapStorageBackticks(
        'Simmer `2 tbsp` sauce for `5 min`. Store in refrigerator for `3 days` or `3-5 days in the fridge`.'
      )
    ).toBe(
      'Simmer `2 tbsp` sauce for `5 min`. Store in refrigerator for 3 days or 3-5 days in the fridge.'
    );
  });
});
