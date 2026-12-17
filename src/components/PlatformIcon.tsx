import { ClipboardPaste, Film, Instagram, Youtube } from 'lucide-react';
import type { RecipeStatus, SourcePlatform } from '../domain/types.ts';

export function PlatformIcon({
  platform,
  className = 'w-3.5 h-3.5'
}: {
  platform: SourcePlatform;
  className?: string;
}) {
  if (platform === 'youtube') {
    return <Youtube className={className} aria-label="YouTube" />;
  }
  if (platform === 'instagram') {
    return <Instagram className={className} aria-label="Instagram" />;
  }
  if (platform === 'paste') {
    return <ClipboardPaste className={className} aria-label="Pasted Recipe" />;
  }
  return <Film className={className} aria-label="Upload" />;
}

const STATUS_LABELS: Record<RecipeStatus, string> = {
  draft: 'Draft',
  to_try: 'To Try',
  cooked: 'Cooked'
};

export function StatusPill({ status }: { status: RecipeStatus }) {
  const isDraft = status === 'draft';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium tracking-[0.02em] hairline-border ${
        isDraft
          ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
          : 'surface-subtle text-muted'
      }`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
