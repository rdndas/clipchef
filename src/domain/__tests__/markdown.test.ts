import { describe, expect, it } from 'vitest';
import { parseRecipeMarkdown, serializeRecipeMarkdown } from '../markdown.ts';
import { DEMO_SEEDS } from '../demoRecipes.ts';

describe('parseRecipeMarkdown & serializeRecipeMarkdown', () => {
  it('parses and round-trips canonical PRD markdown with ingredient subgroups and Personal Notes', () => {
    const sample = DEMO_SEEDS[0].markdown;
    const parsed = parseRecipeMarkdown(sample);

    expect(parsed.title).toBe('Garlic Butter Paneer Tikka');
    expect(parsed.source_platform).toBe('instagram');
    expect(parsed.servings).toBe(2);
    expect(parsed.prep_time_min).toBe(15);
    expect(parsed.cook_time_min).toBe(15);
    expect(parsed.status).toBe('draft');
    expect(parsed.favorite).toBe(false);
    expect(parsed.tags).toEqual(['indian', 'quick', 'vegetarian']);
    expect(parsed.ingredientGroups).toHaveLength(2);
    expect(parsed.ingredientGroups[0].name).toBe('For the Marinade');
    expect(parsed.ingredientGroups[0].items).toContain('Salt, to taste');
    expect(parsed.ingredientGroups[1].name).toBe('For Searing');
    expect(parsed.steps).toHaveLength(3);
    expect(parsed.personalNotes).toBe(
      'A squeeze of lemon right before serving cuts through the garlic butter.'
    );

    const serialized = serializeRecipeMarkdown(parsed);
    const reparsed = parseRecipeMarkdown(serialized);
    expect(reparsed).toEqual(parsed);
  });

  it('handles multiline YAML tag lists and external edits gracefully', () => {
    const obsidianEdited = `---
title: "Pasta: Aglio e Olio"
source_url: https://www.youtube.com/watch?v=abc123
source_platform: youtube
servings: 4
prep_time_min: 5
cook_time_min: 12
status: to_try
favorite: true
tags:
  - italian
  - quick
language: en
created_at: 2026-12-16T01:00:00Z
---

## Ingredients

- 400 g spaghetti
- 4 cloves garlic

## Steps

1. Boil pasta for \`9 min\`.
2. Toast garlic in \`3 tbsp\` olive oil.

## Personal Notes

Use plenty of pasta water.
`;
    const parsed = parseRecipeMarkdown(obsidianEdited);
    expect(parsed.title).toBe('Pasta: Aglio e Olio');
    expect(parsed.tags).toEqual(['italian', 'quick']);
    expect(parsed.favorite).toBe(true);
    expect(parsed.ingredientGroups).toEqual([
      { name: '', items: ['400 g spaghetti', '4 cloves garlic'] }
    ]);

    const serialized = serializeRecipeMarkdown(parsed);
    expect(serialized).toContain('title: "Pasta: Aglio e Olio"');
    expect(parseRecipeMarkdown(serialized)).toEqual(parsed);
  });

  it('applies safe defaults when frontmatter fields are missing', () => {
    const minimal = `## Ingredients\n- 1 cup rice\n\n## Steps\n1. Cook rice.\n`;
    const parsed = parseRecipeMarkdown(minimal);
    expect(parsed.title).toBe('Untitled Recipe');
    expect(parsed.servings).toBe(2);
    expect(parsed.status).toBe('draft');
    expect(parsed.favorite).toBe(false);
    expect(parsed.source_platform).toBe('upload');
  });

  it('strips backticks from refrigerator/storage durations when serializing markdown', () => {
    const parsed = parseRecipeMarkdown(`## Ingredients\n- 1 cup rice\n\n## Steps\n1. Simmer for \`10 min\` with \`1 cup\` rice.\n2. Store in the refrigerator for up to \`3 days\` (or \`1-2 weeks\` frozen).\n`);
    const serialized = serializeRecipeMarkdown(parsed);

    expect(serialized).toContain('1. Simmer for `10 min` with `1 cup` rice.');
    expect(serialized).toContain('2. Store in the refrigerator for up to 3 days (or 1-2 weeks frozen).');
  });
});
