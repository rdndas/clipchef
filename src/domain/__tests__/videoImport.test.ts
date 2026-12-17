import { describe, expect, it } from 'vitest';
import type { Recipe } from '../types.ts';
import { reanalyzePreservingUserFields } from '../videoImport.ts';

describe('reanalyzePreservingUserFields', () => {
  it('preserves personalNotes, status, favorite, created_at, source_url, and source_platform', () => {
    const existing: Recipe = {
      title: 'Old Title',
      source_url: 'https://www.youtube.com/watch?v=xyz123',
      source_platform: 'youtube',
      servings: 2,
      prep_time_min: 10,
      cook_time_min: 15,
      status: 'cooked',
      favorite: true,
      tags: ['old'],
      language: 'en',
      created_at: '2026-01-01T00:00:00Z',
      ingredientGroups: [{ name: '', items: ['1 cup old flour'] }],
      steps: ['Old step'],
      personalNotes: 'Use extra lemon and less salt!'
    };

    const extracted: Recipe = {
      title: 'Updated Garlic Paneer',
      source_url: 'https://www.youtube.com/watch?v=different',
      source_platform: 'paste',
      servings: 4,
      prep_time_min: 20,
      cook_time_min: 12,
      status: 'draft',
      favorite: false,
      tags: ['indian', 'paneer'],
      language: 'en',
      created_at: '2026-12-16T00:00:00Z',
      ingredientGroups: [{ name: 'Marinade', items: ['250 g paneer'] }],
      steps: ['Sear paneer for `6 min`.'],
      personalNotes: 'AI should not overwrite my notes'
    };

    const merged = reanalyzePreservingUserFields(existing, extracted);

    expect(merged.title).toBe('Updated Garlic Paneer');
    expect(merged.servings).toBe(4);
    expect(merged.prep_time_min).toBe(20);
    expect(merged.cook_time_min).toBe(12);
    expect(merged.tags).toEqual(['indian', 'paneer']);
    expect(merged.ingredientGroups).toEqual([{ name: 'Marinade', items: ['250 g paneer'] }]);
    expect(merged.steps).toEqual(['Sear paneer for `6 min`.']);

    // Strictly preserved user-owned fields:
    expect(merged.personalNotes).toBe('Use extra lemon and less salt!');
    expect(merged.status).toBe('cooked');
    expect(merged.favorite).toBe(true);
    expect(merged.created_at).toBe('2026-01-01T00:00:00Z');
    expect(merged.source_url).toBe('https://www.youtube.com/watch?v=xyz123');
    expect(merged.source_platform).toBe('youtube');
  });
});
