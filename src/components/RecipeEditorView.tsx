import { ArrowLeft, Code2, Info, Plus, Save, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { serializeRecipeMarkdown } from '../domain/markdown.ts';
import type {
  IngredientGroup,
  PasteMissingFields,
  Recipe,
  RecipeStatus,
  SourcePlatform,
  VaultRecipeRecord
} from '../domain/types.ts';
import { detectSourcePlatform, normalizeSourceUrl } from '../domain/url.ts';

interface RecipeEditorViewProps {
  existingRecord?: VaultRecipeRecord;
  initialRecipe?: Recipe;
  conversionMeta?: {
    engine: 'gemini' | 'local';
    missingFields: PasteMissingFields;
  };
  allRecipes: VaultRecipeRecord[];
  onCancel: () => void;
  onSave: (recipe: Recipe) => Promise<void>;
  onDelete?: () => Promise<void>;
  onOpenDuplicate: (id: string) => void;
}

function makeEmptyRecipe(): Recipe {
  return {
    title: '',
    source_url: '',
    source_platform: 'upload',
    servings: 2,
    prep_time_min: 10,
    cook_time_min: 15,
    status: 'to_try',
    favorite: false,
    tags: [],
    language: 'en',
    created_at: new Date().toISOString(),
    ingredientGroups: [{ name: '', items: [''] }],
    steps: [''],
    personalNotes: ''
  };
}

export function RecipeEditorView({
  existingRecord,
  initialRecipe,
  conversionMeta,
  allRecipes,
  onCancel,
  onSave,
  onDelete,
  onOpenDuplicate
}: RecipeEditorViewProps) {
  const initial = existingRecord
    ? existingRecord.recipe
    : initialRecipe ?? makeEmptyRecipe();

  const [title, setTitle] = useState(initial.title);
  const [sourceUrl, setSourceUrl] = useState(initial.source_url);
  const [sourcePlatform, setSourcePlatform] = useState<SourcePlatform>(initial.source_platform);
  const [servings, setServings] = useState(initial.servings);
  const [prepTime, setPrepTime] = useState(initial.prep_time_min);
  const [cookTime, setCookTime] = useState(initial.cook_time_min);
  const [status, setStatus] = useState<RecipeStatus>(initial.status);
  const [favorite, setFavorite] = useState(initial.favorite);
  const [tagsInput, setTagsInput] = useState(initial.tags.join(', '));
  const [ingredientGroups, setIngredientGroups] = useState<IngredientGroup[]>(
    initial.ingredientGroups.length > 0 ? initial.ingredientGroups : [{ name: '', items: [''] }]
  );
  const [steps, setSteps] = useState<string[]>(initial.steps.length > 0 ? initial.steps : ['']);
  const [personalNotes, setPersonalNotes] = useState(initial.personalNotes);
  const [showMarkdown, setShowMarkdown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const [editedServings, setEditedServings] = useState(false);
  const [editedPrep, setEditedPrep] = useState(false);
  const [editedCook, setEditedCook] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const missingSummaryParts = useMemo(() => {
    if (!conversionMeta) return [];
    const { missingFields } = conversionMeta;
    const parts: string[] = [];
    if (missingFields.servingsDefaulted) {
      parts.push('Servings defaulted to 2');
    }
    if (missingFields.prepTimeMissing && missingFields.cookTimeMissing) {
      parts.push('Prep & cook times not found');
    } else if (missingFields.prepTimeMissing) {
      parts.push('Prep time not found');
    } else if (missingFields.cookTimeMissing) {
      parts.push('Cook time not found');
    }
    if (missingFields.unmeasuredIngredientCount > 0) {
      parts.push(
        `${missingFields.unmeasuredIngredientCount} of ${missingFields.totalIngredientCount} ingredients have no quantities`
      );
    }
    return parts;
  }, [conversionMeta]);

  const highlightServings = Boolean(conversionMeta?.missingFields.servingsDefaulted && !editedServings);
  const highlightPrep = Boolean(conversionMeta?.missingFields.prepTimeMissing && !editedPrep);
  const highlightCook = Boolean(conversionMeta?.missingFields.cookTimeMissing && !editedCook);

  const duplicateMatch = useMemo(() => {
    const norm = normalizeSourceUrl(sourceUrl);
    if (!norm) return null;
    return (
      allRecipes.find(
        (r) => r.id !== existingRecord?.id && normalizeSourceUrl(r.recipe.source_url) === norm
      ) ?? null
    );
  }, [sourceUrl, allRecipes, existingRecord?.id]);

  const draftRecipe: Recipe = {
    title: title.trim() || 'Untitled Recipe',
    source_url: normalizeSourceUrl(sourceUrl),
    source_platform: sourcePlatform,
    servings: Math.max(1, Number(servings) || 1),
    prep_time_min: Math.max(0, Number(prepTime) || 0),
    cook_time_min: Math.max(0, Number(cookTime) || 0),
    status,
    favorite,
    tags: tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    language: initial.language || 'en',
    created_at: initial.created_at,
    ingredientGroups: ingredientGroups
      .map((g) => ({
        name: g.name.trim(),
        items: g.items.map((i) => i.trim()).filter(Boolean)
      }))
      .filter((g) => g.items.length > 0),
    steps: steps.map((s) => s.trim()).filter(Boolean),
    personalNotes: personalNotes.trim()
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a recipe title.');
      return;
    }
    const hasIngredient = ingredientGroups.some((g) => g.items.some((i) => i.trim().length > 0));
    const hasStep = steps.some((s) => s.trim().length > 0);
    if (!hasIngredient && !hasStep) {
      setError('Add at least one ingredient or cooking step before saving.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave(draftRecipe);
    } catch (err) {
      setError((err as Error).message || 'Failed to save recipe.');
      setSaving(false);
    }
  };

  const isDirty =
    title !== initial.title ||
    sourceUrl !== initial.source_url ||
    sourcePlatform !== initial.source_platform ||
    servings !== initial.servings ||
    prepTime !== initial.prep_time_min ||
    cookTime !== initial.cook_time_min ||
    status !== initial.status ||
    favorite !== initial.favorite ||
    tagsInput !== initial.tags.join(', ') ||
    personalNotes !== initial.personalNotes ||
    JSON.stringify(ingredientGroups) !==
      JSON.stringify(
        initial.ingredientGroups.length > 0 ? initial.ingredientGroups : [{ name: '', items: [''] }]
      ) ||
    JSON.stringify(steps) !== JSON.stringify(initial.steps.length > 0 ? initial.steps : ['']);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const form = document.getElementById('recipe-editor-form') as HTMLFormElement | null;
        form?.requestSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleCancelClick = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      window.setTimeout(() => setConfirmDiscard(false), 4000);
      return;
    }
    onCancel();
  };

  return (
    <form id="recipe-editor-form" onSubmit={handleSubmit} className="space-y-6 pb-10">
      <div className="sticky top-14 z-20 bg-[var(--bg-canvas)]/95 backdrop-blur-sm py-3 -mx-1 px-1 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleCancelClick}
          className={`inline-flex items-center gap-1.5 text-sm font-medium ${
            confirmDiscard ? 'text-amber-600 dark:text-amber-400' : 'text-muted hover:text-ink'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          {confirmDiscard ? 'Discard changes?' : 'Cancel'}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Recipe'}
          </button>
        </div>
      </div>

      {conversionMeta && !nudgeDismissed && (
        <div className="hairline-border rounded-2xl surface-subtle p-4 flex items-start justify-between gap-3 border-amber-300/70 dark:border-amber-700/60">
          <div className="flex items-start gap-2.5 min-w-0">
            <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-medium text-ink">Converted from pasted text</p>
              <p className="text-muted leading-relaxed">
                {missingSummaryParts.length > 0
                  ? `${missingSummaryParts.join('. ')}. You can save now or fill them in below.`
                  : 'Check the fields below and save when ready.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNudgeDismissed(true)}
            aria-label="Dismiss notice"
            className="p-1 rounded-lg text-muted hover:text-ink shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="hairline-border rounded-xl surface-subtle p-3 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Core Metadata */}
      <section className="hairline-border rounded-2xl surface-card p-5 space-y-4">
        <h2 className="font-heading text-lg font-semibold text-ink">
          {existingRecord ? 'Edit Recipe' : 'New Recipe'}
        </h2>

        <div className="space-y-1.5">
          <label htmlFor="editor-title" className="block text-xs font-medium text-muted">
            Title
          </label>
          <input
            id="editor-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Garlic Butter Paneer Tikka"
            className="w-full h-11 px-3 rounded-lg surface-canvas border border-[var(--border-control)] text-sm text-ink focus:border-[var(--accent-primary)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 space-y-1.5">
            <label htmlFor="editor-source-url" className="block text-xs font-medium text-muted">
              Source URL (optional)
            </label>
            <input
              id="editor-source-url"
              type="url"
              value={sourceUrl}
              onChange={(e) => {
                const val = e.target.value;
                setSourceUrl(val);
                if (val.trim() && sourcePlatform === 'upload') {
                  setSourcePlatform(detectSourcePlatform(val));
                }
              }}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full h-11 px-3 rounded-lg surface-canvas border border-[var(--border-control)] text-sm text-ink focus:border-[var(--accent-primary)]"
            />
            {duplicateMatch && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                A recipe with this link already exists:{' '}
                <button
                  type="button"
                  onClick={() => onOpenDuplicate(duplicateMatch.id)}
                  className="underline font-medium"
                >
                  Open {duplicateMatch.recipe.title}
                </button>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="editor-platform" className="block text-xs font-medium text-muted">
              Platform
            </label>
            <select
              id="editor-platform"
              value={sourcePlatform}
              onChange={(e) => setSourcePlatform(e.target.value as SourcePlatform)}
              className="w-full py-2.5 px-3 rounded-lg surface-canvas border border-[var(--border-control)] text-sm text-ink leading-5"
            >
              <option value="upload">Manual / Upload</option>
              <option value="paste">Pasted Text</option>
              <option value="youtube">YouTube</option>
              <option value="instagram">Instagram</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="editor-servings"
              className="flex items-center justify-between text-xs font-medium text-muted"
            >
              <span>Base Servings</span>
              {highlightServings && (
                <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                  Default
                </span>
              )}
            </label>
            <input
              id="editor-servings"
              type="number"
              min={1}
              value={servings}
              onChange={(e) => {
                setServings(Number(e.target.value));
                setEditedServings(true);
              }}
              className={`w-full h-11 px-3 rounded-lg surface-canvas border text-sm text-ink tabular-nums ${
                highlightServings ? 'border-amber-400 dark:border-amber-600' : 'border-[var(--border-control)]'
              }`}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="editor-prep-time"
              className="flex items-center justify-between text-xs font-medium text-muted"
            >
              <span>Prep (min)</span>
              {highlightPrep && (
                <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                  Optional
                </span>
              )}
            </label>
            <input
              id="editor-prep-time"
              type="number"
              min={0}
              value={prepTime}
              onChange={(e) => {
                setPrepTime(Number(e.target.value));
                setEditedPrep(true);
              }}
              className={`w-full h-11 px-3 rounded-lg surface-canvas border text-sm text-ink tabular-nums ${
                highlightPrep ? 'border-amber-400 dark:border-amber-600' : 'border-[var(--border-control)]'
              }`}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="editor-cook-time"
              className="flex items-center justify-between text-xs font-medium text-muted"
            >
              <span>Cook (min)</span>
              {highlightCook && (
                <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                  Optional
                </span>
              )}
            </label>
            <input
              id="editor-cook-time"
              type="number"
              min={0}
              value={cookTime}
              onChange={(e) => {
                setCookTime(Number(e.target.value));
                setEditedCook(true);
              }}
              className={`w-full h-11 px-3 rounded-lg surface-canvas border text-sm text-ink tabular-nums ${
                highlightCook ? 'border-amber-400 dark:border-amber-600' : 'border-[var(--border-control)]'
              }`}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="editor-status" className="block text-xs font-medium text-muted">
              Status
            </label>
            <select
              id="editor-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as RecipeStatus)}
              className="w-full py-2.5 px-3 rounded-lg surface-canvas border border-[var(--border-control)] text-sm text-ink leading-5"
            >
              <option value="draft">Draft</option>
              <option value="to_try">To Try</option>
              <option value="cooked">Cooked</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="sm:col-span-2 space-y-1.5">
            <label htmlFor="editor-tags" className="block text-xs font-medium text-muted">
              Tags (comma separated)
            </label>
            <input
              id="editor-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="indian, quick, vegetarian"
              className="w-full h-11 px-3 rounded-lg surface-canvas border border-[var(--border-control)] text-sm text-ink"
            />
          </div>
          <label className="h-11 px-3 rounded-lg surface-subtle border border-[var(--border-control)] flex items-center gap-2.5 cursor-pointer text-sm text-ink">
            <input
              type="checkbox"
              checked={favorite}
              onChange={(e) => setFavorite(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
            Mark as Favorite
          </label>
        </div>
      </section>

      {/* Ingredients */}
      <section className="hairline-border rounded-2xl surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-semibold text-ink">Ingredients</h3>
            {conversionMeta && conversionMeta.missingFields.unmeasuredIngredientCount > 0 && (
              <p className="text-[11px] text-muted mt-0.5">
                Optional: add quantities (e.g. 1 tsp) to ingredients you want to scale.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              setIngredientGroups((prev) => [...prev, { name: '', items: [''] }])
            }
            className="h-8 px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Group
          </button>
        </div>

        <div className="space-y-4">
          {ingredientGroups.map((group, gIdx) => (
            <div key={gIdx} className="p-3.5 rounded-xl surface-subtle hairline-border space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={group.name}
                  onChange={(e) => {
                    const next = [...ingredientGroups];
                    next[gIdx] = { ...group, name: e.target.value };
                    setIngredientGroups(next);
                  }}
                  placeholder="Optional group heading (e.g. For the Marinade)"
                  className="flex-1 h-9 px-3 rounded-lg surface-canvas hairline-border text-xs font-medium text-ink"
                />
                {ingredientGroups.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setIngredientGroups((prev) => prev.filter((_, idx) => idx !== gIdx))
                    }
                    className="p-2 rounded-lg text-muted hover:text-ink"
                    aria-label="Remove ingredient group"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {group.items.map((item, iIdx) => (
                  <div key={iIdx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={item}
                      onChange={(e) => {
                        const next = [...ingredientGroups];
                        const items = [...group.items];
                        items[iIdx] = e.target.value;
                        next[gIdx] = { ...group, items };
                        setIngredientGroups(next);
                      }}
                      placeholder="e.g. 250 g paneer, cubed"
                      className="flex-1 h-10 px-3 rounded-lg surface-canvas hairline-border text-sm text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...ingredientGroups];
                        const items = group.items.filter((_, idx) => idx !== iIdx);
                        next[gIdx] = { ...group, items: items.length ? items : [''] };
                        setIngredientGroups(next);
                      }}
                      className="p-2 rounded-lg text-muted hover:text-ink"
                      aria-label="Remove ingredient"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = [...ingredientGroups];
                  next[gIdx] = { ...group, items: [...group.items, ''] };
                  setIngredientGroups(next);
                }}
                className="h-9 px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Ingredient
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Steps */}
      <section className="hairline-border rounded-2xl surface-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-semibold text-ink">Steps</h3>
            <p className="text-xs text-muted">
              Put amounts or times inside <code>` `</code> marks (like <code>`2 tbsp`</code> or{' '}
              <code>`6 min`</code>) so they scale or start a timer.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSteps((prev) => [...prev, ''])}
            className="h-8 px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Step
          </button>
        </div>

        <div className="space-y-2.5">
          {steps.map((step, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <span className="w-6 h-10 flex items-center justify-center text-xs font-semibold text-muted tabular-nums shrink-0">
                {idx + 1}.
              </span>
              <textarea
                rows={3}
                value={step}
                onChange={(e) => {
                  const next = [...steps];
                  next[idx] = e.target.value;
                  setSteps(next);
                }}
                placeholder="Describe this step..."
                style={{ fieldSizing: 'content' } as React.CSSProperties}
                className="flex-1 min-h-[4.5rem] p-2.5 rounded-lg surface-canvas hairline-border text-sm text-ink resize-y"
              />
              <button
                type="button"
                onClick={() =>
                  setSteps((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : ['']))
                }
                className="p-2 mt-1 rounded-lg text-muted hover:text-ink"
                aria-label="Remove step"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Personal Notes */}
      <section className="hairline-border rounded-2xl surface-card p-5 space-y-2">
        <h3 className="font-heading text-base font-semibold text-ink">Personal Notes</h3>
        <textarea
          rows={3}
          value={personalNotes}
          onChange={(e) => setPersonalNotes(e.target.value)}
          placeholder="Tweaks, substitutions, or serving reminders..."
          className="w-full p-3 rounded-lg surface-canvas border border-[var(--border-control)] text-sm text-ink resize-y"
        />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setShowMarkdown((v) => !v)}
          className="h-10 px-3 rounded-lg text-xs font-medium text-muted hover:text-ink inline-flex items-center gap-1.5"
        >
          <Code2 className="w-3.5 h-3.5" />
          {showMarkdown ? 'Hide Markdown' : 'View Markdown'}
        </button>

        {existingRecord && onDelete && (
          <div>
            {confirmDelete ? (
              <div className="w-full sm:w-auto p-3.5 rounded-xl surface-card border border-red-300 dark:border-red-800/70 flex flex-wrap items-center justify-between gap-3 animate-stage-fade">
                <span className="text-xs font-medium text-ink">
                  Delete &ldquo;{title.trim() || 'this recipe'}&rdquo;?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-9 px-3 rounded-lg btn-secondary text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete()}
                    className="h-9 px-3.5 rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="h-10 px-3.5 rounded-lg border border-[var(--border-control)] text-xs font-medium inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Recipe
              </button>
            )}
          </div>
        )}
      </div>

      {showMarkdown && (
        <pre className="hairline-border rounded-2xl surface-subtle p-4 text-xs text-ink whitespace-pre-wrap break-words font-mono leading-relaxed animate-stage-fade">
          {serializeRecipeMarkdown(draftRecipe)}
        </pre>
      )}
    </form>
  );
}
