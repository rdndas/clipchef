import { Clock, Search, Star, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ImportJob, RecipeStatus, VaultRecipeRecord } from '../domain/types.ts';
import { ImportJobBanner } from './ImportJobBanner.tsx';
import { PLATFORM_LABELS, PlatformIcon, StatusPill } from './PlatformIcon.tsx';

export type LibraryFilter = 'all' | RecipeStatus | 'favorites';

interface LibraryViewProps {
  recipes: VaultRecipeRecord[];
  activeFilter: LibraryFilter;
  importJobs: ImportJob[];
  onFilterChange: (filter: LibraryFilter) => void;
  onSelectRecipe: (id: string) => void;
  onToggleFavorite: (record: VaultRecipeRecord) => void;
  onRetryImportJob: (job: ImportJob) => void;
  onDismissImportJob: (jobId: string) => void;
  onUploadFallbackForJob: (job: ImportJob) => void;
  onOpenSettings: () => void;
}

export function LibraryView({
  recipes,
  activeFilter,
  importJobs,
  onFilterChange,
  onSelectRecipe,
  onToggleFavorite,
  onRetryImportJob,
  onDismissImportJob,
  onUploadFallbackForJob,
  onOpenSettings
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLSelectElement)
      ) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const draftCount = useMemo(
    () => recipes.filter((r) => r.recipe.status === 'draft').length,
    [recipes]
  );

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of recipes) {
      for (const tag of r.recipe.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([tag]) => tag);
  }, [recipes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes
      .filter((rec) => {
        if (activeFilter === 'favorites' && !rec.recipe.favorite) return false;
        if (
          (activeFilter === 'draft' || activeFilter === 'to_try' || activeFilter === 'cooked') &&
          rec.recipe.status !== activeFilter
        ) {
          return false;
        }
        if (selectedTag && !rec.recipe.tags.includes(selectedTag)) return false;
        if (!q) return true;

        if (rec.recipe.title.toLowerCase().includes(q)) return true;
        if (rec.recipe.tags.some((t) => t.toLowerCase().includes(q))) return true;
        for (const group of rec.recipe.ingredientGroups) {
          if (group.items.some((item) => item.toLowerCase().includes(q))) {
            return true;
          }
        }
        return false;
      })
      .sort((a, b) => b.recipe.created_at.localeCompare(a.recipe.created_at));
  }, [recipes, activeFilter, selectedTag, query]);

  const filterChips: Array<{ id: LibraryFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'draft', label: draftCount > 0 ? `Drafts (${draftCount})` : 'Drafts' },
    { id: 'to_try', label: 'To Try' },
    { id: 'cooked', label: 'Cooked' },
    { id: 'favorites', label: 'Favorites' }
  ];

  return (
    <div className="space-y-5">
      <ImportJobBanner
        jobs={importJobs}
        onOpenRecipe={onSelectRecipe}
        onRetryJob={onRetryImportJob}
        onDismissJob={onDismissImportJob}
        onUploadFallback={onUploadFallbackForJob}
        onOpenSettings={onOpenSettings}
      />

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search recipes by title or ingredient..."
          aria-label="Search recipes by title or ingredient"
          className="w-full h-11 pl-10 pr-12 rounded-xl surface-card border border-[var(--border-control)] text-sm text-ink placeholder:text-muted focus:border-[var(--accent-primary)] transition-colors"
        />
        {!query && (
          <kbd
            aria-hidden="true"
            className="hidden sm:inline-flex items-center justify-center h-6 px-1.5 rounded border border-[var(--border-hairline)] surface-subtle text-[11px] font-medium text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
          >
            /
          </kbd>
        )}
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-muted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Filter Chips */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {filterChips.map((chip) => {
            const active = activeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(chip.id)}
                className={`min-h-[40px] sm:min-h-[36px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                  active
                    ? 'btn-primary'
                    : 'surface-card border border-[var(--border-hairline)] text-muted hover-pill-glow'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {allTags.length > 0 && (
          <div
            className="flex flex-nowrap overflow-x-auto items-center gap-1.5 pb-1 -mx-1 px-1"
            aria-label="Filter by tag"
          >
            {allTags.map((tag) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTag(active ? null : tag)}
                  className={`min-h-[36px] shrink-0 px-3 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                    active
                      ? 'btn-primary'
                      : 'surface-subtle border border-[var(--border-hairline)] text-muted hover-pill-glow'
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Recipe Grid */}
      {filtered.length === 0 ? (
        <div className="hairline-border rounded-2xl surface-card p-10 text-center space-y-3">
          <div>
            <p className="font-heading text-base font-semibold text-ink mb-1">
              No recipes found
            </p>
            <p className="text-sm text-muted">
              {query || selectedTag || activeFilter !== 'all'
                ? 'No recipes match your current search or filters.'
                : 'Tap Add Recipe to save your first recipe.'}
            </p>
          </div>
          {(query || selectedTag || activeFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedTag(null);
                onFilterChange('all');
              }}
              className="h-10 px-4 rounded-xl btn-secondary text-xs font-medium inline-flex items-center justify-center"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filtered.map((rec) => {
            const totalMin = rec.recipe.prep_time_min + rec.recipe.cook_time_min;
            return (
              <article
                key={rec.id}
                className={`group relative hairline-border rounded-2xl surface-card hover:bg-[var(--bg-subtle)] transition-colors ${
                  rec.recipe.favorite ? 'card-favorite' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectRecipe(rec.id)}
                  className="w-full h-full text-left p-4 pr-14 rounded-2xl flex flex-col justify-between gap-3"
                >
                  <div className="min-w-0">
                    <h3 className="font-heading text-[18px] leading-[24px] font-semibold tracking-[-0.01em] text-ink line-clamp-2">
                      {rec.recipe.title}
                    </h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <PlatformIcon platform={rec.recipe.source_platform} />
                        <span>{PLATFORM_LABELS[rec.recipe.source_platform]}</span>
                      </span>
                      {totalMin > 0 && (
                        <>
                          <span aria-hidden="true">•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {totalMin} min
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">•</span>
                      <span>
                        {rec.recipe.servings} {rec.recipe.servings === 1 ? 'serving' : 'servings'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <StatusPill status={rec.recipe.status} />
                    {rec.recipe.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-full text-[11px] font-medium surface-subtle hairline-border text-muted"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(rec)}
                  aria-label={rec.recipe.favorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-pressed={rec.recipe.favorite}
                  className="absolute top-2 right-2 w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <Star
                    key={String(rec.recipe.favorite)}
                    className={`w-4 h-4 ${
                      rec.recipe.favorite
                        ? 'fill-amber-400 text-amber-500 animate-pop-subtle'
                        : ''
                    }`}
                  />
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
