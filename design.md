# ClipChef Design System & UI Architecture

This document captures the current visual design, token system, typography, layout patterns, components, and interaction details implemented in ClipChef (`index.html`, `src/index.css`, `src/App.tsx`, and `src/components/*`).

---

## 1. Design Philosophy

ClipChef is a **personal recipe vault** built for calm, high-legibility reading and hands-on kitchen use.

- **Warm, editorial minimalism:** Uses warm parchment (`#f5f0e8`) and cast-iron espresso (`#100f0d`) surfaces paired with burnt terracotta accents (`#c2410c` / `#fb923c`).
- **Structure over heavy elevation:** Separates surfaces with `1px` hairline borders (`.hairline-border`) and subtle background shifts rather than heavy drop shadows or neon glows.
- **Culinary semantic color:** Uses distinct, restrained palettes for recipe states and kitchen interactions—**Sage** (cooked / scaled quantities), **Saffron** (drafts / timers), and **Slate** (to try).
- **Kitchen-first ergonomics:** Supports system/light/dark themes, `tabular-nums` alignment on all quantities and countdowns, generous touch targets (`44px` on icon actions), and a distraction-free full-screen Cook Mode.

---

## 2. Color Tokens & Surfaces

All theme tokens are defined in `src/index.css` under `:root` (light) and `.dark` (dark). Theme initialization runs inline in `index.html` before first paint using `localStorage` key `clipchef-theme` (`system` | `light` | `dark`) and updates `<meta name="theme-color">`.

### Core Surfaces & Ink

| Token | Light Mode | Dark Mode | Usage |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#f5f0e8` | `#100f0d` | App background & sticky header backdrop |
| `--bg-surface` | `#fffdf9` | `#1a1815` | Cards, sheets, modals, timer bar |
| `--bg-subtle` | `#ece5d9` | `#24211d` | Secondary pills, hover fills, notices |
| `--border-hairline` | `#e2d9cb` | `#2e2a25` | Card borders, dividers, subtle badges |
| `--border-control` | `#b5aa9a` | `#655d53` | Inputs, secondary buttons, disabled CTAs |
| `--ink-primary` | `#1c1917` | `#f5f2ec` | Headings, body copy, primary labels |
| `--ink-muted` | `#57534e` | `#a8a29e` | Metadata, secondary labels, placeholders |

### Brand Accent & Primary Actions

| Token | Light Mode | Dark Mode | Usage |
| :--- | :--- | :--- | :--- |
| `--accent-primary` | `#c2410c` | `#fb923c` | Focus rings, caret, active icons, links |
| `--accent-soft` | `rgba(194, 65, 12, 0.1)` | `rgba(251, 146, 60, 0.14)` | Text selection highlight, soft accents |
| `--cta-bg` | `#c2410c` | `#c2410c` | Primary buttons (`.btn-primary`) |
| `--cta-bg-hover` | `#9a3412` | `#ea580c` | Primary button hover state |
| `--cta-ink` | `#ffffff` | `#ffffff` | Primary button text/icons |

### Culinary Semantic Tokens

| Semantic Group | CSS Classes | Light (`bg` / `border` / `ink`) | Dark (`bg` / `border` / `ink`) | Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Sage** | `.status-cooked`, `.qty-scaled` | `#ebf5ee` / `#b8dcc4` / `#22593c` | `#11261b` / `#24573d` / `#86efac` | `Cooked` status pill, scaled inline quantities |
| **Saffron** | `.status-draft`, `.timer-pill` | `#fef4e2` / `#e8c78a` / `#92400e` | `#2a1f0f` / `#6e4a16` / `#fcd34d` | `Draft` status pill, draft review banner, tappable step timers |
| **Slate** | `.status-to_try` | `#edf4f8` / `#bdd6e4` / `#234e66` | `#122430` / `#264b63` / `#93c5fd` | `To Try` status pill |

### Special Surface Treatments

- **`.signin-atmosphere`**: Soft radial terracotta gradient (`ellipse 70% 55% at 50% 20%`, `rgba(194, 65, 12, 0.07)` light / `rgba(251, 146, 60, 0.08)` dark) behind the Sign-In view.
- **`.sync-pill-success`**: Subtle emerald border and tint (`rgba(16, 185, 129, 0.45)` / `0.08` light) for the Drive `Synced` pill.
- **`.card-favorite`**: Subtle amber border and tint (`rgba(217, 119, 6, 0.45)` / `rgba(245, 158, 11, 0.05)` light) on favorited recipe cards.

---

## 3. Typography

Loaded via Google Fonts in `index.html` with antialiasing configured in `src/index.css`:

- **Display & Headings (`h1`, `h2`, `h3`, `.font-heading`):** `'Bricolage Grotesque', 'Karla', sans-serif` (weights `600`, `700`), with `letter-spacing: -0.02em`.
- **Body & Controls:** `'Karla', -apple-system, BlinkMacSystemFont, sans-serif` (weights `400`, `500`, `600`, `700`).
- **Tabular Numerals (`.tabular-nums`):** Applied to servings counters, prep/cook durations, step indicators, sync timestamps, and timer countdowns.

---

## 4. Layout & Navigation Shell

- **Content Width:** Centered `max-w-[960px]` container with `px-5` horizontal padding (`src/App.tsx`).
- **Sticky Top Header:** `h-14`, `bg-[var(--bg-canvas)]/95 backdrop-blur-sm`, hairline bottom border.
  - Left: ClipChef icon + wordmark button (returns to Library and resets filter to `all`).
  - Right: Connection/Sync status pill (`Offline`, `Synced`/`Syncing` with shimmer border when active, or `Demo Mode`), desktop `Add Recipe` CTA (`hidden sm:inline-flex`), `Settings` icon button (`w-11 h-11`), and `Sign Out` / `Exit Demo` icon button (`w-11 h-11`) with an inline confirmation popover.
- **Mobile Floating Action Button:** On the Library route (`sm:hidden`), a fixed pill (`+ Add`, `h-12 px-5 rounded-full btn-primary`) sits at the bottom right, offset dynamically by `--timer-bar-height`.
- **Dynamic Bottom Clearance:** `MultiTimerBar` measures its own height via `ResizeObserver` and writes `--timer-bar-height` to `:root` so `<main>` and the mobile FAB never collide with active timers.

---

## 5. Views & Core Components

### `SignInView` (`src/components/SignInView.tsx`)
- Responsive 1-column (`max-w-[420px]`) on mobile expanding to a 12-column grid (`lg:max-w-[860px]`) on desktop.
- **Left Card:** Brand mark, headline, Google Drive OAuth action (or disabled fallback when unconfigured), optional `Try Demo` button in dev mode, and Drive folder-scope privacy note.
- **Right Card:** Interactive culinary preview (`Crispy Chili Oil Ramen`) with a live `- / +` servings scaler and clickable 3-second mini timer.

### `LibraryView` (`src/components/LibraryView.tsx`)
- **`ImportJobBanner`:** Centered shimmering pill (`warm-progress-shimmer`) cycling through cooking stages while a video import runs; expands into `status-cooked` completion cards (`Open Draft`) or error/fallback recovery cards.
- **Search Bar:** Full-width `h-11` input with `/` keyboard shortcut hint (`hidden sm:inline-flex`) and clear button.
- **Filter Chips:** Status pills (`All`, `Drafts (N)`, `To Try`, `Cooked`, `Favorites`) plus a horizontally scrollable row of top `#tag` pills.
- **Recipe Grid:** `grid-cols-1 sm:grid-cols-2 gap-4`. Cards show a 2-line clamped `Bricolage Grotesque` title, platform icon + label, total time, base servings, status pill, up to 3 tag pills, and a `44x44` favorite star button in the top-right corner.

### `RecipeDetailView` (`src/components/RecipeDetailView.tsx`)
- **Top Bar:** `Back` / `Back to Library` (with two-tap unsaved-notes discard guard), desktop `Start Cook Mode` (`hidden sm:inline-flex`), `Edit`, and `Re-import` (with upload fallback for video recipes).
- **Draft Review Banner:** Shown for `draft` recipes with quick review actions.
- **Scaling & Content:** Interactive `- N servings +` stepper with `Save default` option, checkable ingredients list, numbered steps with `.qty-scaled` inline quantity highlights and `.timer-pill` buttons, and an inline Personal Notes editor.

### `CookModeView` (`src/components/CookModeView.tsx`)
- Full-screen overlay (`<main>` receives `aria-hidden` and `inert` while active).
- **Header:** Exit button, recipe title + step counter, `Screen Awake` wake-lock toggle (`useWakeLock`), and `Ingredients` drawer toggle (showing unchecked count).
- **Step Stage:** Large, high-contrast step card supporting horizontal swipe gestures and `ArrowLeft` / `ArrowRight` / `Escape` keyboard navigation, inline scaled quantities, tappable step timers, and an inline `CustomTimerForm`.
- **Slide-Over Ingredients Drawer:** Focus-trapped drawer allowing live ingredient checking and serving adjustments mid-cook.
- **Footer:** Previous / Next step navigation and `Mark Cooked` / `Done` completion state (`.animate-cook-complete`).

### `RecipeEditorView` (`src/components/RecipeEditorView.tsx`)
- Structured editor for title, source URL/platform (with duplicate URL detection), base servings, prep/cook times, status, tags, grouped ingredients, multi-line steps, and Personal Notes.
- Includes a Markdown preview toggle (`serializeRecipeMarkdown`), unsaved-changes discard guard, and inline delete confirmation.

### `AddRecipeSheet` (`src/components/AddRecipeSheet.tsx`)
- Bottom sheet on mobile (`.animate-sheet-up`), centered modal on `sm+` (`.sm:animate-modal-in`) with focus trap and `Escape` dismissal.
- Three tabs: **Video Link / Upload** (with clipboard paste, duplicate URL check, and 30 MB MP4/MOV/WebM upload), **Paste Recipe** (AI or local parser pre-filling the editor), and **Manual**.

### `MultiTimerBar` (`src/components/MultiTimerBar.tsx`)
- Fixed bottom bar (`z-[60]`, `bg-[var(--bg-surface)]/95 backdrop-blur-md`) displaying active, paused, and completed timers with progress fill, `+1m` bump, pause/play, inline rename, dismiss, and `CustomTimerForm`.

### `SettingsView` (`src/components/SettingsView.tsx`)
- Card-based layout covering **Recipe Vault Sync** (Drive status & manual sync / Demo reset), **Appearance** (System / Light / Dark segmented control), **Output Language**, **Personal Gemini Key (BYOK)** with show/hide toggle, and **Share to ClipChef** iOS/Android setup instructions.

---

## 6. Motion & Accessibility

### Purposeful Motion (`src/index.css`)
- **Progress & Feedback:** `.warm-progress-shimmer` (2.4s gradient sweep), `.animate-scale-flash` (320ms sage flash on quantity scaling), `.animate-check-draw` (180ms SVG stroke draw), `.animate-pop-subtle` (180ms star favorite pop), `.animate-timer-done` (emerald border pulse).
- **Transitions:** `.animate-sheet-up` (240ms), `.sm:animate-modal-in` (200ms), `.animate-stage-fade` (200ms), `.animate-step-next` / `.animate-step-prev` (180ms), `.animate-drawer-in` (220ms), `.animate-cook-complete` (280ms).
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` disables shimmers, flashes, and pulses, and collapses spatial animations to a `120ms` `fade-in`.

### Accessibility Baseline
- `2px` solid `--accent-primary` `:focus-visible` outlines with `2px` offset across interactive elements.
- Native WebKit search cancel buttons hidden so custom clear buttons are never duplicated.
- `aria-live="polite"` regions on import banners and detail notices; `role="dialog"` and focus trapping on `AddRecipeSheet`, `CookModeView` ingredients drawer, and sign-out confirmation.
- Minimum `44px` (`w-11 h-11`) touch targets on header icon buttons and recipe card favorite toggles.
