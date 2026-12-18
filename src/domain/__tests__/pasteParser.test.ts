import { describe, expect, it } from 'vitest';
import { parseRecipeMarkdown, serializeRecipeMarkdown } from '../markdown.ts';
import { parsePastedRecipeText } from '../pasteParser.ts';

const SEA_BREAM_POST = `*   Tawa Sea Bream fish fry
* 
•  Sea bream fish - cleaned & cut
*   Black peppercorns
*   Jeera (cumin seeds)
*   Coriander seeds
*   Kashmiri red chillies
*   Desiccated coconut
*   ½ onion
*   Garlic cloves
*   Salt
*   Chilli powder - optional
*   Chilli flakes - optional
*   Tamarind pulp
*   Coconut oil
*   Curry leaves
Method
1.    Dry roast *black peppercorns, jeera and coriander seeds* until fragrant. Transfer to a plate.
2.    Separately roast *Kashmiri red chillies, and desiccated coconut* until aromatic.
Transfer everything to a mixer jar.
1.    Add *½ onion, garlic cloves and salt* to the jar. Grind everything into a smooth, thick masala.
2.    Add *chilli powder, chilli flakes and tamarind pulp* if desired. Mix well.
3.    Apply the masala generously to the *sea bream* and marinate well.
4.    Heat *coconut oil* on a tawa and shallow-fry the fish on medium heat until beautifully cooked and crispy on the outside.
5.    In the same tawa, add a little more coconut oil and fry the *leftover masala* Add curry leaves and fry until aromatic.
6.    Spread the fried masala over the fish and serve hot`;

describe('parsePastedRecipeText', () => {
  it('converts messy social post (Tawa Sea Bream) faithfully without inventing quantities', () => {
    const result = parsePastedRecipeText(SEA_BREAM_POST, {
      sourceUrl: 'https://www.instagram.com/p/XYZ123/?igsh=abc'
    });

    expect(result.engine).toBe('local');
    expect(result.recipe.title).toBe('Tawa Sea Bream fish fry');
    expect(result.recipe.source_platform).toBe('paste');
    expect(result.recipe.source_url).toBe('https://www.instagram.com/p/XYZ123/');

    const items = result.recipe.ingredientGroups.flatMap((g) => g.items);
    expect(items).toHaveLength(14);
    expect(items).toContain('Sea bream fish - cleaned & cut');
    expect(items).toContain('Black peppercorns');
    expect(items).toContain('½ onion');
    expect(items).toContain('Chilli powder (optional)');
    expect(items).toContain('Chilli flakes (optional)');

    // 9 steps: 2 initial + 1 unnumbered sentence + 6 renumbered steps
    expect(result.recipe.steps).toHaveLength(9);
    expect(result.recipe.steps[0]).toBe(
      'Dry roast black peppercorns, jeera and coriander seeds until fragrant. Transfer to a plate.'
    );
    expect(result.recipe.steps[2]).toBe('Transfer everything to a mixer jar.');
    expect(result.recipe.steps[3]).toBe(
      'Add `½ onion`, garlic cloves and salt to the jar. Grind everything into a smooth, thick masala.'
    );

    expect(result.missingFields).toEqual({
      servingsDefaulted: true,
      prepTimeMissing: true,
      cookTimeMissing: true,
      unmeasuredIngredientCount: 13,
      totalIngredientCount: 14
    });
  });

  it('extracts metadata, ingredient sub-groups, and notes from structured text', () => {
    const structured = `Garlic Butter Noodles
Servings: 4
Prep: 10 min
Cook: 15 min

Ingredients:
For the sauce:
- 2 tbsp soy sauce
- 1 tsp chili oil
Noodles:
- 300 g egg noodles

Steps:
1. Boil noodles for 6 min.
2. Toss with 2 tbsp soy sauce and serve.

Notes:
Best served immediately.`;

    const result = parsePastedRecipeText(structured);
    expect(result.recipe.title).toBe('Garlic Butter Noodles');
    expect(result.recipe.servings).toBe(4);
    expect(result.recipe.prep_time_min).toBe(10);
    expect(result.recipe.cook_time_min).toBe(15);
    expect(result.recipe.ingredientGroups).toEqual([
      { name: 'For the sauce', items: ['2 tbsp soy sauce', '1 tsp chili oil'] },
      { name: 'Noodles', items: ['300 g egg noodles'] }
    ]);
    expect(result.recipe.steps).toEqual([
      'Boil noodles for `6 min`.',
      'Toss with `2 tbsp` soy sauce and serve.'
    ]);
    expect(result.recipe.personalNotes).toBe('Best served immediately.');
    expect(result.missingFields).toEqual({
      servingsDefaulted: false,
      prepTimeMissing: false,
      cookTimeMissing: false,
      unmeasuredIngredientCount: 0,
      totalIngredientCount: 3
    });
  });

  it('round-trips source_platform: paste through serializeRecipeMarkdown and parseRecipeMarkdown', () => {
    const result = parsePastedRecipeText(SEA_BREAM_POST);
    const md = serializeRecipeMarkdown(result.recipe);
    expect(md).toContain('source_platform: paste');

    const reparsed = parseRecipeMarkdown(md);
    expect(reparsed.source_platform).toBe('paste');
    expect(reparsed.title).toBe('Tawa Sea Bream fish fry');
    expect(reparsed.steps).toHaveLength(9);
  });

  it('does not leave backticks on refrigerator/storage durations in pasted steps', () => {
    const pasted = `Overnight Oats
Ingredients:
- 1 cup oats

Steps:
1. Mix 1 cup oats and chill for 10 min.
2. Store in the refrigerator for \`3 days\` or up to 5 days.`;

    const result = parsePastedRecipeText(pasted);
    expect(result.recipe.steps).toEqual([
      'Mix `1 cup` oats and chill for `10 min`.',
      'Store in the refrigerator for 3 days or up to 5 days.'
    ]);
  });
});
