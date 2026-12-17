# ClipChef

ClipChef turns cooking videos into personal, scalable recipes stored as portable Markdown files in the user's own Google Drive.

## Language

**Recipe**:
A structured cooking guide stored as a single Markdown file, containing a title, optional source link, source platform (`youtube`, `instagram`, `upload`, or `paste`), base servings, prep/cook times, ingredients, steps, tags, status, and personal notes.
_Avoid_: Dish, Post, Note, Document

**Paste Recipe**:
A text conversion flow that turns raw recipe text copied from a social caption, message, or webpage into a structured Recipe pre-filled in the Editor.
_Avoid_: Text scrape, Copy-paste note

**Base Servings**:
The original serving count saved inside a Recipe file, used as the reference point for scaling quantities.
_Avoid_: Default yield, Portion size

**Scaled View**:
A temporary, non-destructive view of a Recipe where ingredient quantities and inline step quantities are recalculated for a chosen serving count.
_Avoid_: Modified recipe, Resized copy

**Import Job**:
A background extraction request that converts a shared video link or uploaded video file into a Draft Recipe.
_Avoid_: Scrape, Conversion, Download

**Draft Recipe**:
A newly imported Recipe automatically saved with an unreviewed status until the user reviews or edits it.
_Avoid_: Inbox item, Pending video, Unsaved preview

**Cook Mode**:
A distraction-free kitchen view of a Recipe with large step cards, interactive step timers, and an active screen lock.
_Avoid_: Kitchen view, Step player

**Personal Notes**:
User-authored tweaks and reminders stored inside a Recipe file and preserved independently of serving scaling.
_Avoid_: Comments, Annotations

**Recipe Vault**:
The dedicated folder in the user's Google Drive that holds all Recipe Markdown files as the single source of truth.
_Avoid_: Library folder, Drive directory, Cloud storage
