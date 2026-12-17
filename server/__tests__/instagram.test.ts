import { describe, expect, it } from 'vitest';
import { canonicalizeInstagramUrl } from '../instagram.js';

describe('canonicalizeInstagramUrl', () => {
  it('canonicalizes reel, reels, and post URLs while stripping tracking params', () => {
    expect(
      canonicalizeInstagramUrl('https://www.instagram.com/reel/ABC123xyz/?igsh=foo&utm_source=ig')
    ).toBe('https://www.instagram.com/reel/ABC123xyz/');
    expect(canonicalizeInstagramUrl('https://instagram.com/reels/XYZ789')).toBe(
      'https://www.instagram.com/reel/XYZ789/'
    );
    expect(canonicalizeInstagramUrl('https://m.instagram.com/p/DZEwmHKRvVW/')).toBe(
      'https://www.instagram.com/p/DZEwmHKRvVW/'
    );
  });

  it('returns null for non-Instagram or profile-only URLs', () => {
    expect(canonicalizeInstagramUrl('https://www.instagram.com/somechef/')).toBeNull();
    expect(canonicalizeInstagramUrl('https://www.youtube.com/watch?v=abc123')).toBeNull();
    expect(canonicalizeInstagramUrl('not a url')).toBeNull();
  });
});
