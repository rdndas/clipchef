export interface DemoSeed {
  id: string;
  fileName: string;
  markdown: string;
}

export const DEMO_SEEDS: DemoSeed[] = [
  {
    id: 'demo-garlic-butter-paneer-tikka',
    fileName: 'garlic-butter-paneer-tikka.md',
    markdown: `---
title: Garlic Butter Paneer Tikka
source_url: https://www.instagram.com/reel/ABC123/
source_platform: instagram
servings: 2
prep_time_min: 15
cook_time_min: 15
status: draft
favorite: false
tags: [indian, quick, vegetarian]
language: en
created_at: 2026-12-16T01:00:00Z
---

## Ingredients

### For the Marinade
- 250 g paneer, cubed
- 1/2 cup hung curd (thick yogurt)
- 1 tsp Kashmiri red chili powder
- Salt, to taste

### For Searing
- 1.5 tbsp salted butter
- 3 cloves garlic, minced

## Steps

1. Toss the paneer with the marinade ingredients and rest for \`15 min\`.
2. Melt \`1.5 tbsp\` salted butter in a \`10-inch\` skillet and sear the paneer on medium heat for \`6 min\` until golden.
3. Add \`3 cloves\` minced garlic and toss for \`2 min\` until fragrant.

## Personal Notes

Extra squeeze of lemon right before serving makes it pop.
`
  },
  {
    id: 'demo-crispy-chili-oil-ramen',
    fileName: 'crispy-chili-oil-ramen.md',
    markdown: `---
title: Crispy Chili Oil Ramen
source_url: https://www.youtube.com/watch?v=dQw4w9WgXcQ
source_platform: youtube
servings: 2
prep_time_min: 5
cook_time_min: 10
status: to_try
favorite: true
tags: [noodles, spicy, quick]
language: en
created_at: 2026-12-15T18:30:00Z
---

## Ingredients

- 2 packs ramen noodles (discard seasoning packets)
- 2 tbsp chili crisp
- 2 tbsp light soy sauce
- 1 tsp toasted sesame oil
- 2 scallions, thinly sliced
- 2 soft-boiled eggs

## Steps

1. Boil water in a medium pot and cook ramen noodles for \`3 min\` until just tender, then drain reserving \`1/4 cup\` noodle water.
2. Whisk \`2 tbsp\` chili crisp, \`2 tbsp\` light soy sauce, and \`1 tsp\` toasted sesame oil in each serving bowl.
3. Toss noodles with the sauce and reserved water, then top with sliced scallions and soft-boiled eggs.

## Personal Notes

Add a spoonful of peanut butter to the bowl for a creamier sesame broth.
`
  },
  {
    id: 'demo-lemon-herb-sheet-pan-salmon',
    fileName: 'lemon-herb-sheet-pan-salmon.md',
    markdown: `---
title: Lemon Herb Sheet-Pan Salmon
source_url: ""
source_platform: upload
servings: 4
prep_time_min: 10
cook_time_min: 14
status: cooked
favorite: false
tags: [seafood, high-protein, weeknight]
language: en
created_at: 2026-12-14T12:00:00Z
---

## Ingredients

- 600 g salmon fillets, skin-on
- 2 tbsp olive oil
- 1 lemon, thinly sliced
- 4 cloves garlic, smashed
- Freshly cracked black pepper, to taste

## Steps

1. Preheat oven to \`200°C\` and line a baking sheet with parchment paper.
2. Rub salmon fillets with \`2 tbsp\` olive oil, \`4 cloves\` smashed garlic, and pepper.
3. Top with lemon slices and roast for \`14 min\` until flaky and tender.

## Personal Notes

Works great with asparagus tossed on the same tray for the last 8 minutes.
`
  }
];
