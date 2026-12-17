import { describe, expect, it } from 'vitest';
import { detectSourcePlatform, normalizeSourceUrl, slugifyRecipeFilename } from '../url.ts';

describe('normalizeSourceUrl', () => {
  it('canonicalizes YouTube watch, shorts, youtu.be, and mobile links', () => {
    expect(normalizeSourceUrl('https://youtu.be/dQw4w9WgXcQ?si=xyz123')).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
    expect(normalizeSourceUrl('https://www.youtube.com/shorts/abcDEF123?feature=share')).toBe(
      'https://www.youtube.com/watch?v=abcDEF123'
    );
    expect(normalizeSourceUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ&pp=ygUI')).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
  });

  it('canonicalizes Instagram reel/post URLs and strips tracking parameters', () => {
    expect(normalizeSourceUrl('https://www.instagram.com/reel/ABC123/?igsh=MzRlODBiNWFlZA==')).toBe(
      'https://www.instagram.com/reel/ABC123/'
    );
    expect(normalizeSourceUrl('https://instagram.com/reels/XYZ789/?utm_source=ig_web')).toBe(
      'https://www.instagram.com/reel/XYZ789/'
    );
  });

  it('handles empty URLs cleanly', () => {
    expect(normalizeSourceUrl('   ')).toBe('');
  });
});

describe('detectSourcePlatform', () => {
  it('detects youtube, instagram, and upload fallback', () => {
    expect(detectSourcePlatform('https://youtu.be/abc')).toBe('youtube');
    expect(detectSourcePlatform('https://www.instagram.com/reel/123/')).toBe('instagram');
    expect(detectSourcePlatform('')).toBe('upload');
  });
});

describe('slugifyRecipeFilename', () => {
  it('creates clean slug filenames and appends -2, -3 on collision', () => {
    expect(slugifyRecipeFilename('Garlic Butter Paneer Tikka')).toBe(
      'garlic-butter-paneer-tikka.md'
    );
    expect(
      slugifyRecipeFilename('Garlic Butter Paneer Tikka', [
        'garlic-butter-paneer-tikka.md',
        'garlic-butter-paneer-tikka-2.md'
      ])
    ).toBe('garlic-butter-paneer-tikka-3.md');
  });
});
