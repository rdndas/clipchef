# ClipChef v1 — Product Requirements Document (PRD)

> **Status:** Approved & Ready for Implementation  
> **Domain Glossary:** [CONTEXT.md](../CONTEXT.md)  
> **Google Stitch Designs:** [https://stitch.withgoogle.com/projects/11188039714104156787](https://stitch.withgoogle.com/projects/11188039714104156787)

---

## 1. Product Overview & Problem Statement

Cooking videos on Instagram and YouTube are easy to bookmark, but hard to actually cook from: bookmarks pile up across platforms, ingredients aren't listed cleanly, and quantities can't be adjusted for the number of servings you want to make.

**ClipChef** is a fast, distraction-free Progressive Web App (PWA) for desktop, Android, and iOS that turns cooking videos into clean, scalable **Recipe** Markdown (`.md`) files stored directly in the user's own Google Drive **Recipe Vault**.

### Target Audience & Rollout Strategy
* **v1 Launch:** Built for personal/family use (2+ users) so it can run immediately without Google OAuth brand-verification delays.
* **Public-Ready Architecture:** Uses Google's non-sensitive `drive.file` scope (no paid CASA security audit required) and supports an optional Bring Your Own Key (BYOK) Gemini setting so it can open to the public in v2 without re-architecting.

---

## 2. Scope & Explicit Non-Goals

| In Scope (v1) | Out of Scope / Deferred (v2+) |
| :--- | :--- |
| Responsive Web App / PWA (desktop, Android, iOS) | Native iOS/Android App Store wrappers (Capacitor/native) |
| YouTube URLs, Instagram URLs, 1-tap video upload fallback, + Paste Recipe text conversion | TikTok and written recipe blog URL scraping |
| Prep/cook time, Base Servings, ingredients, steps, tags, Personal Notes | Equipment needed & AI-estimated calories/macros |
| Non-destructive serving-size scaling (ingredients + inline step quantities) | Automatic Metric ↔ US Imperial unit conversion |
| Single-video background import (`Draft Recipe` auto-save) | Batch multi-link paste queue |
| Search (title/ingredient) + auto-tags + status (`Draft`, `To Try`, `Cooked`, `Favorite`) | Custom user folders or collections |
| Full-screen Cook Mode with Wake Lock & multi-timer bottom bar | Offline editing / conflict merge queue |

---

## 3. Domain Glossary

Canonical terms are maintained in [CONTEXT.md](../CONTEXT.md):

* **Recipe:** A structured cooking guide stored as a single `.md` file (title, optional source link, source platform, base servings, prep/cook times, ingredients, steps, tags, status, personal notes).
* **Paste Recipe:** A text conversion flow that turns raw recipe text copied from a social caption, message, or webpage into a structured Recipe pre-filled in the Editor.
* **Base Servings:** The original serving count saved inside a Recipe file, used as the reference point for scaling.
* **Scaled View:** A temporary, non-destructive view of a Recipe where ingredient quantities and inline step quantities are recalculated for a chosen serving count.
* **Import Job:** A background extraction request converting a shared video link or uploaded video file into a Draft Recipe.
* **Draft Recipe:** A newly imported Recipe automatically saved with `status: draft` until reviewed or marked ready.
* **Cook Mode:** A distraction-free kitchen view with large step cards, interactive step timers, and an active screen lock.
* **Personal Notes:** User-authored tweaks and reminders stored inside a Recipe file and preserved independently of serving scaling or AI re-analysis.
* **Recipe Vault:** The dedicated `clipchef/` folder in the user's Google Drive holding all Recipe `.md` files as the single source of truth.

---

## 4. Functional Requirements

### 4.1 Video Ingestion & Gemini Extraction
* **YouTube URLs:** Passed directly to Gemini via `fileData.fileUri` (supports `youtube.com/watch`, `youtu.be`, and `youtube.com/shorts` for public videos; processes both audio and visual frames/on-screen text).
* **Instagram Reels & Manual Video Upload:** Because Meta APIs do not expose video streams for other users' Reels and server-side scraping is blocked by anti-bot/login walls, pasting an Instagram link attempts/prompts ingestion and offers a calm **1-tap Upload Video File** fallback (supporting `.mp4`, `.mov`, `.webm` up to 2 GB via Gemini's File API, polled until `ACTIVE`).
* **Background Import Job:** Submitting a link or video starts a background Import Job so the user can keep browsing. On completion, the Recipe is automatically saved to the Google Drive Recipe Vault as a **Draft Recipe** (`status: draft`).
* **Duplicate Link Detection:** `source_url` is normalized (stripping tracking params like `igsh`, `si`, `utm_*` and canonicalizing YouTube short links) before checking existing Recipes. Duplicates open the existing Recipe (with a **Re-analyze** option) instead of spending Gemini tokens twice. Manual video uploads leave `source_url` empty and skip deduplication.
* **Output Language & API Key:** Default output language is English (`en`), translating regional audio/captions while preserving authentic dish/ingredient names (e.g., *jeera / cumin*). Configurable in Settings. Uses the app-managed Gemini API key by default, with an optional BYOK field in Settings.
* **Paste Recipe (Text-to-Markdown):** Users can copy and paste raw recipe text from any social post, caption, or message (plus an optional Source URL). Conversion runs through Gemini Flash-Lite (`POST /api/import/text`) with an automatic client-side local parser fallback when offline or unconfigured, then opens pre-filled in the Recipe Editor with a calm visual nudge highlighting any missing optional fields (servings, prep/cook times, or unmeasured ingredients).

### 4.2 Serving-Size Scaling
* **Non-Destructive Scaled View:** Adjusting the `- / +` Servings Stepper recalculates quantities in memory without modifying the `.md` file in Drive.
* **Friendly Kitchen Fractions:** Decimals snap cleanly to culinary fractions (`1/4`, `1/3`, `1/2`, `2/3`, `3/4`) or clean decimals (`1.5`), leaving non-numeric lines (`Salt, to taste`, `a pinch`) unchanged.
* **Inline Step Scaling:** Scales backtick-wrapped quantities inside `## Steps` (e.g., `` `1.5 tbsp` ``) while leaving temperatures (`180°C`) and pan sizes (`10-inch`) untouched.
* **Reset & Save Default:** Includes a 1-tap **Reset** to Base Servings and an optional **Save as new default** action that updates `servings` and base quantities in the `.md` file.

### 4.3 Cook Mode & Multi-Timer System
* **Kitchen-First View:** Large, high-contrast step cards with Prev/Next/swipe navigation and a collapsible **Ingredients** drawer.
* **Screen Wake Lock:** Acquires `navigator.wakeLock.request('screen')` on user gesture and re-acquires on `visibilitychange` (with a muted `<video>` fallback for iOS PWAs below iOS 18.4).
* **Concurrent Timers:** Tapping any duration pill in a step (e.g., `` `6 min` ``) starts a timer in a **sticky bottom multi-timer bar**. Multiple timers run simultaneously with **Pause / Resume / +1m / Cancel** controls and an audible **Web Audio API chime** on completion.

### 4.4 Library, Search & Organization
* **Text-First Cards:** Displays title, source platform icon (`YouTube`, `Instagram`, `Upload`), total time (`prep + cook`), auto-tags, favorite star, and status pill (`Draft`, `To Try`, `Cooked`).
* **Instant Search & Filters:** Client-side search across recipe titles and ingredients, plus filter chips (`All`, `Drafts`, `To Try`, `Cooked`, `Favorites`, and auto-tags).

### 4.5 Editing, Re-analysis & Drive Sync
* **Structured Editor:** In-app form for editing title, servings, prep/cook times, tags, ingredient groups, steps, and Personal Notes, writing straight back to Drive.
* **Safe Re-analysis:** Triggering **Re-analyze with Gemini** refreshes AI-extracted ingredients, steps, times, and tags while **always preserving `## Personal Notes`, `status`, and `favorite`**.
* **External Edit Sync:** Incremental sync via Google Drive `changes.list` + `md5Checksum` detects `.md` edits made outside ClipChef (e.g., in Obsidian or Drive) and refreshes the local IndexedDB cache automatically.

### 4.6 Platform Sharing & Offline Mode
* **Android PWA Share Target:** Installed Android PWAs register `share_target` in `manifest.json` (`GET` for shared URLs; `POST` `multipart/form-data` intercepted by the Service Worker for shared video files).
* **iOS Share Bridge:** Because iOS does not support Web Share Target, Settings provides a guided **Apple Shortcut** (`?url=...` or `webapp://.../share?url=...` for links; `POST` upload for video files).
* **Read-Only Offline Mode:** Synced Recipes remain readable, scalable, checkable, and cookable (including Cook Mode timers) offline via IndexedDB. A subtle `Offline` pill appears and Save/Import actions are disabled until back online.

---

## 5. Canonical Markdown (`.md`) Schema & Recipe Vault Layout

* **Folder & Naming:** Flat `clipchef/` folder in Google Drive using clean slug filenames (`clipchef/garlic-butter-paneer-tikka.md`, appending `-2`, `-3` on collision) so status/tag changes never move files.
* **Frontmatter Fields:** `title`, `source_url`, `source_platform` (`youtube` | `instagram` | `upload` | `paste`), `servings`, `prep_time_min`, `cook_time_min`, `status` (`draft` | `to_try` | `cooked`), `favorite` (`true` | `false`), `tags` (array), `language` (ISO 639-1), `created_at` (ISO 8601).

```markdown
---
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

1. Toss the paneer with the marinade ingredients and rest for `15 min`.
2. Melt `1.5 tbsp` salted butter in a skillet and sear the paneer on medium heat for `6 min` until golden.
3. Add `3 cloves` minced garlic and toss for `2 min` until fragrant.

## Personal Notes

Extra squeeze of lemon right before serving makes it pop.
```

---

## 6. Screen Inventory & Navigation

### Navigation Chrome
* **Desktop:** Minimal top header (`ClipChef` wordmark, Search, Sync/Offline pill, Settings) + floating `+ Add` button.
* **Mobile:** Minimal top header + 4-item bottom tab bar (`Library`, `Drafts`, `Favorites`, `Settings`) + floating `+ Add` button.

### 7 Screens
1. **Sign-In / Connect Drive:** Google Sign-In (`drive.file`) + mobile share setup link.
2. **Recipe Library (Home):** Search bar, filter chips, live Import Job banner, text-first recipe cards.
3. **Add / Import Sheet:** Create Recipe Manually, **Paste Recipe** (raw text + optional Source URL converted into a pre-filled Recipe Editor), URL input + `Import` button, duplicate-link handler, blocked-link **1-tap Upload Video File** fallback.
4. **Recipe Detail View:** Draft review bar (`Mark Ready`), header actions (`Start Cook Mode`, `Edit`, `Re-analyze`), desktop 2-column / mobile stacked Ingredients & Steps, `- / +` Servings Stepper, Personal Notes.
5. **Cook Mode:** Full-screen step cards, `Screen Awake` pill, Ingredients drawer, Prev/Next, sticky bottom multi-timer bar.
6. **Recipe Editor:** Structured form for all Recipe fields + Personal Notes.
7. **Settings:** Output language, Theme (`System` / `Light` / `Dark`), optional BYOK Gemini key, Drive Sync status + *Sync Now*, iOS Apple Shortcut guide.

---

## 7. Visual Design System & Google Stitch Links

* **Aesthetic:** Crisp Modern Minimalist (Light & Dark Mode), inspired by Notion and Linear—pure `#FFFFFF` canvas, `1px solid #E2E8F0` hairline borders (no drop shadows), `#0F172A` ink, `#18181B` primary CTAs, **Plus Jakarta Sans** headings, and **Inter** body/labels (`tabular-nums` for quantities and timers).
* **Google Stitch Project:** [ClipChef v1 - Crisp Modern Minimalist](https://stitch.withgoogle.com/projects/11188039714104156787) (`Project ID: 11188039714104156787`, `Design System: assets/00c9e7358998424fa111aa297a7c55cb`).
* **Approved Core 4 Screens:**
  * `ClipChef — Library Home` (`MOBILE`, ID: `d037656a56e54e0c9b30a8e509108271`)
  * `ClipChef — Recipe Detail View` (`DESKTOP`, ID: `3832a988d7a9493089aded5a9d2d621a`)
  * `ClipChef — Cook Mode` (`MOBILE`, ID: `fbf9a2e79e27471b962ada289ec8f62f`)
  * `ClipChef — Add Recipe Modal (Instagram Fallback)` (`MOBILE`, ID: `f3b74f77254e4e38aabb30a61a41e346`)

---

## 8. Lean Technical Architecture & Non-Functional Requirements

* **Frontend PWA:** **React + Vite + Tailwind CSS + `vite-plugin-pwa`** (static SPA).
* **Client Primitives:** **`idb`** (~1.2 KB IndexedDB wrapper) + **purpose-built TypeScript `.md` parser/serializer** + native **Web Audio API** timer chime.
* **Backend & Hosting:** Single lightweight **Google Cloud Run** container (**Node.js + Hono**) serving static Vite assets and thin stateless `/api/*` endpoints using the official **`@google/genai`** SDK (with resumable Gemini File API upload + polling).
* **Auth & Sync:** Stateless Backend OAuth Code Flow (`drive.file` non-sensitive scope) storing the refresh token in an **encrypted HTTP-only cookie** (zero server database).
* **Performance & Cost:**
  * Recipe browsing, search, scaling, and Cook Mode load instantaneously from IndexedDB (~0 ms network dependency).
  * Cloud Run scales to zero (`min-instances = 0`) and stays within the **\$0/month** free tier (2M requests/month) for personal/family usage.
  * Gemini Flash-Lite class models cost roughly **\$0.0016–\$0.0018 per minute** of video.

---

## 9. Recommended Build Phases

1. **Phase 1 — Foundation & Drive Vault:** Scaffold React + Vite + Cloud Run (Hono), implement `drive.file` encrypted-cookie OAuth, `idb` cache, `.md` parser/scaler, Library Home, Recipe Detail View, and Recipe Editor.
   * **Phase 1.5 (Pre-Phase 2) — Paste Recipe:** Add **Paste Recipe** raw text-to-Markdown conversion via Gemini (`POST /api/import/text`) with an automatic local parser fallback, `source_platform: paste`, and a pre-filled Recipe Editor visual nudge.
2. **Phase 2 — Gemini Ingestion Pipeline:** Implement YouTube URL extraction, resumable File API video upload + polling, duplicate URL normalization/detection, Draft Recipe auto-save, and Re-analyze.
3. **Phase 3 — Kitchen & Mobile Polish:** Build Cook Mode (multi-timer bar + Web Audio chime + Wake Lock), Dark Mode, offline PWA caching, Android `share_target`, and the iOS Apple Shortcut setup guide.
