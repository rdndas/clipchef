import { describe, expect, it } from 'vitest';
import { extractSharedUrl } from '../shareTarget.ts';

describe('extractSharedUrl', () => {
  it('prefers the explicit url param', () => {
    const params = new URLSearchParams({
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      text: 'Check this out https://example.com'
    });
    expect(extractSharedUrl(params)).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it('extracts URL from Android share text when url param is missing', () => {
    const params = new URLSearchParams({
      title: 'Garlic Paneer',
      text: 'Look at this recipe! https://www.instagram.com/reel/ABC123/?igsh=xyz.'
    });
    expect(extractSharedUrl(params)).toBe('https://www.instagram.com/reel/ABC123/?igsh=xyz');
  });

  it('returns null when no URL is present', () => {
    const params = new URLSearchParams({ title: 'Just text', text: 'No link here' });
    expect(extractSharedUrl(params)).toBeNull();
  });
});
