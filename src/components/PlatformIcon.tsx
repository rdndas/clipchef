import { ClipboardPaste, Film, Instagram, Youtube } from 'lucide-react';
import type { RecipeStatus, SourcePlatform } from '../domain/types.ts';

export const PLATFORM_LABELS: Record<SourcePlatform, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  paste: 'Pasted',
  upload: 'Upload'
};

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
    return <ClipboardPaste className={className} aria-label="Pasted" />;
  }
  return <Film className={className} aria-label="Upload" />;
}

const STATUS_LABELS: Record<RecipeStatus, string> = {
  draft: 'Draft',
  to_try: 'To Try',
  cooked: 'Cooked'
};

export const STATUS_STYLES: Record<RecipeStatus, string> = {
  draft: 'status-draft',
  to_try: 'status-to_try',
  cooked: 'status-cooked'
};

export function StatusPill({ status }: { status: RecipeStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium tracking-[0.02em] border ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
