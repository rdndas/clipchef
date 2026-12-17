import { describe, expect, it } from 'vitest';
import {
  bakeScaledRecipe,
  formatQuantity,
  parseStepSegments,
  scaleIngredientLine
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
});
