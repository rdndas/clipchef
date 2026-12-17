import { describe, expect, it } from 'vitest';
import {
  assessDescriptionCompleteness,
  canonicalizeYouTubeUrl,
  extractYouTubeVideoId
} from '../youtube.js';

describe('extractYouTubeVideoId & canonicalizeYouTubeUrl', () => {
  it('extracts IDs from watch, youtu.be, shorts, and mobile URLs', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=abc123XYZ&si=foo')).toBe(
      'abc123XYZ'
    );
    expect(extractYouTubeVideoId('https://youtu.be/abc123XYZ?t=12')).toBe('abc123XYZ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/short99?feature=share')).toBe(
      'short99'
    );
    expect(extractYouTubeVideoId('https://m.youtube.com/watch?v=mob42')).toBe('mob42');
    expect(canonicalizeYouTubeUrl('https://youtu.be/abc123XYZ')).toBe(
      'https://www.youtube.com/watch?v=abc123XYZ'
    );
  });

  it('returns null for non-YouTube URLs', () => {
    expect(extractYouTubeVideoId('https://www.instagram.com/reel/ABC123/')).toBeNull();
    expect(extractYouTubeVideoId('not a url')).toBeNull();
  });
});

describe('assessDescriptionCompleteness', () => {
  it('returns complete when both ingredients and numbered steps are present', () => {
    const desc = `
Garlic Butter Paneer Tikka

Ingredients:
- 250 g paneer, cubed
- 1/2 cup hung curd
- 1 tsp Kashmiri red chili powder
- 1.5 tbsp salted butter

Instructions:
1. Toss paneer with marinade and rest 15 min.
2. Sear in butter for 6 min until golden.
3. Serve hot with lemon juice.
`;
    expect(assessDescriptionCompleteness(desc)).toBe('complete');
  });

  it('returns partial when only ingredients are listed without steps', () => {
    const desc = `
Today we are making crispy garlic potatoes! Full method in the video.

Ingredients:
- 500 g baby potatoes
- 2 tbsp olive oil
- 4 cloves garlic, minced
- 1 tsp smoked paprika
`;
    expect(assessDescriptionCompleteness(desc)).toBe('partial');
  });

  it('returns partial for name-first Instagram captions with quantities', () => {
    const desc = `
•PANEER BHUNA MASALA RECIPE•
Ingredients used are-
Curd- 1 cup
Kashmiri chilli powder- 1 Tsp
Paneer- 300-350 grams
Salt to taste
`;
    expect(assessDescriptionCompleteness(desc)).toBe('partial');
  });

  it('returns none for promo links and timestamps only', () => {
    const desc = `
0:00 Intro
1:20 Cooking
Subscribe to my channel!
https://example.com/shop
#cooking #shorts
`;
    expect(assessDescriptionCompleteness(desc)).toBe('none');
    expect(assessDescriptionCompleteness('')).toBe('none');
  });
});
