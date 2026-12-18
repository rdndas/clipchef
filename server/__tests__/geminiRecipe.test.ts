import { describe, expect, it } from 'vitest';
import { normalizeGeminiRecipeOutput, sanitizeStepBackticks } from '../geminiRecipe.js';

describe('sanitizeStepBackticks', () => {
  it('removes backticks from storage durations, temperatures, and pan sizes while keeping quantities and timers', () => {
    const input =
      'Bake at `180°C` in a `10-inch` pan with `2 tbsp` butter for `15 min`. Store leftovers in the refrigerator for `3 days` (or `2-3 weeks` frozen, `up to 5 days` chilled, or `4 days in the fridge`).';

    expect(sanitizeStepBackticks(input)).toBe(
      'Bake at 180°C in a 10-inch pan with `2 tbsp` butter for `15 min`. Store leftovers in the refrigerator for 3 days (or 2-3 weeks frozen, up to 5 days chilled, or 4 days in the fridge).'
    );
  });

  it('keeps scalable ingredients that contain day-old or time words', () => {
    const input = 'Toss `2 slices day-old bread` with `1.5 tbsp` olive oil and `2 tbsp triple sec`.';
    expect(sanitizeStepBackticks(input)).toBe(input);
  });
});

describe('normalizeGeminiRecipeOutput', () => {
  it('strips backticks from refrigerator storage durations when writing recipe steps', () => {
    const { recipe } = normalizeGeminiRecipeOutput(
      {
        title: 'Chilled Pasta Salad',
        servings: 4,
        prep_time_min: 10,
        cook_time_min: 10,
        tags: ['pasta'],
        ingredientGroups: [{ name: '', items: ['200 g pasta'] }],
        steps: [
          'Boil `200 g` pasta for `8 min`.',
          'Store in an airtight container in the refrigerator for up to `3-4 days`.'
        ],
        personalNotes: ''
      },
      {
        sourceUrl: 'https://example.com',
        sourcePlatform: 'paste',
        status: 'draft',
        language: 'en'
      }
    );

    expect(recipe.steps).toEqual([
      'Boil `200 g` pasta for `8 min`.',
      'Store in an airtight container in the refrigerator for up to 3-4 days.'
    ]);
  });
});
