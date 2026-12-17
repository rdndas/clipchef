import { Clock, Search, Star, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ImportJob, RecipeStatus, VaultRecipeRecord } from '../domain/types.ts';
import { ImportJobBanner } from './ImportJobBanner.tsx';
import { PlatformIcon, StatusPill } from './PlatformIcon.tsx';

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
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search recipes by title or ingredient..."
          aria-label="Search recipes by title or ingredient"
          className="w-full h-11 pl-10 pr-10 rounded-lg surface-canvas hairline-border text-sm text-ink placeholder:text-muted focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded text-muted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {filterChips.map((chip) => {
          const active = activeFilter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => onFilterChange(chip.id)}
              className={`h-8 px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                active
                  ? 'btn-primary'
                  : 'surface-canvas hairline-border text-muted hover-pill-glow'
              }`}
            >
              {chip.label}
            </button>
          );
        })}

        {allTags.length > 0 && <span className="h-4 w-px bg-[var(--border-hairline)] shrink-0 mx-1" />}

        {allTags.map((tag) => {
          const active = selectedTag === tag;
          return (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(active ? null : tag)}
              className={`h-8 px-3 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                active
                  ? 'btn-primary'
                  : 'surface-subtle hairline-border text-muted hover-pill-glow'
              }`}
            >
              #{tag}
            </button>
          );
        })}
      </div>

      {/* Recipe Grid */}
      {filtered.length === 0 ? (
        <div className="hairline-border rounded-2xl surface-subtle p-10 text-center">
          <p className="font-heading text-base font-semibold text-ink mb-1">
            No recipes match your view
          </p>
          <p className="text-sm text-muted">
            {query || selectedTag
              ? 'Try clearing your search or tag filter.'
              : 'Tap + Add to create your first Recipe in the Vault.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filtered.map((rec) => {
            const totalMin = rec.recipe.prep_time_min + rec.recipe.cook_time_min;
            return (
              <article
                key={rec.id}
                onClick={() => onSelectRecipe(rec.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectRecipe(rec.id);
                  }
                }}
                className={`group hairline-border rounded-2xl surface-canvas p-4 hover:bg-[var(--bg-subtle)] transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  rec.recipe.favorite ? 'glow-favorite' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-heading text-[18px] leading-[24px] font-semibold tracking-[-0.01em] text-ink truncate">
                      {rec.recipe.title}
                    </h3>
                    <div className="mt-1.5 flex items-center gap-2.5 text-xs text-muted tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <PlatformIcon platform={rec.recipe.source_platform} />
                        <span className="capitalize">{rec.recipe.source_platform}</span>
                      </span>
                      {totalMin > 0 && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {totalMin} min
                          </span>
                        </>
                      )}
                      <span>•</span>
                      <span>{rec.recipe.servings} serv</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(rec);
                    }}
                    aria-label={rec.recipe.favorite ? 'Remove from favorites' : 'Add to favorites'}
                    className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-[var(--bg-subtle)] transition-colors shrink-0"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        rec.recipe.favorite ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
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
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
