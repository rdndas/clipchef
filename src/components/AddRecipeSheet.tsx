import { ClipboardPaste, FilePlus2, Link2, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { convertPastedRecipe } from '../domain/pasteImport.ts';
import type { PasteConversionResult, VaultRecipeRecord } from '../domain/types.ts';
import { detectSourcePlatform, normalizeSourceUrl } from '../domain/url.ts';
import { MAX_VIDEO_UPLOAD_BYTES } from '../domain/videoImport.ts';

type AddTab = 'video' | 'paste' | 'manual';

interface AddRecipeSheetProps {
  open: boolean;
  recipes: VaultRecipeRecord[];
  language: string;
  isOffline: boolean;
  byokKey?: string;
  apifyConfigured?: boolean;
  initialVideoUrl?: string;
  onClose: () => void;
  onCreateManual: () => void;
  onConvertedPaste: (result: PasteConversionResult) => void;
  onOpenExisting: (id: string) => void;
  onImportUrl: (url: string) => void;
  onImportFile: (
    file: File,
    opts?: { sourceUrl?: string; sourcePlatform?: 'instagram' | 'upload' }
  ) => void;
}

export function AddRecipeSheet({
  open,
  recipes,
  language,
  isOffline,
  byokKey,
  apifyConfigured = false,
  initialVideoUrl = '',
  onClose,
  onCreateManual,
  onConvertedPaste,
  onOpenExisting,
  onImportUrl,
  onImportFile
}: AddRecipeSheetProps) {
  const [activeTab, setActiveTab] = useState<AddTab>('video');
  const [pastedText, setPastedText] = useState('');
  const [pasteSourceUrl, setPasteSourceUrl] = useState('');
  const [converting, setConverting] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState(initialVideoUrl);
  const [videoError, setVideoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && initialVideoUrl) {
      setActiveTab('video');
      setVideoUrl(initialVideoUrl);
    }
  }, [open, initialVideoUrl]);

  const handlePasteVideoUrl = async () => {
    try {
      const text = await navigator.clipboard?.readText?.();
      if (text) {
        setVideoUrl(text.trim());
        if (videoError) setVideoError(null);
      }
    } catch {
      // Clipboard permission denied or unsupported
    }
  };

  const pasteDuplicate = useMemo(() => {
    const norm = normalizeSourceUrl(pasteSourceUrl);
    if (!norm) return null;
    return recipes.find((r) => normalizeSourceUrl(r.recipe.source_url) === norm) ?? null;
  }, [pasteSourceUrl, recipes]);

  const videoDuplicate = useMemo(() => {
    const norm = normalizeSourceUrl(videoUrl);
    if (!norm) return null;
    return recipes.find((r) => normalizeSourceUrl(r.recipe.source_url) === norm) ?? null;
  }, [videoUrl, recipes]);

  const detectedPlatform = useMemo(() => detectSourcePlatform(videoUrl), [videoUrl]);

  if (!open) return null;

  const handleConvertPaste = async () => {
    const trimmed = pastedText.trim();
    if (!trimmed) {
      setPasteError('Paste a recipe first to convert it.');
      return;
    }
    setPasteError(null);
    setConverting(true);
    try {
      const result = await convertPastedRecipe(trimmed, {
        sourceUrl: pasteSourceUrl.trim(),
        language,
        isOffline,
        byokKey
      });
      setPastedText('');
      setPasteSourceUrl('');
      onClose();
      onConvertedPaste(result);
    } catch (err) {
      setPasteError((err as Error).message || 'Could not convert pasted recipe.');
    } finally {
      setConverting(false);
    }
  };

  const handleStartUrlImport = () => {
    const trimmed = videoUrl.trim();
    if (!trimmed) {
      setVideoError('Paste a YouTube or Instagram link first.');
      return;
    }
    setVideoError(null);
    setVideoUrl('');
    onClose();
    onImportUrl(trimmed);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
      setVideoError('Video file exceeds the 30 MB upload limit for v1.');
      return;
    }
    setVideoError(null);
    const trimmedUrl = videoUrl.trim();
    const isIg = detectedPlatform === 'instagram';
    setVideoUrl('');
    onClose();
    onImportFile(file, {
      sourceUrl: isIg ? normalizeSourceUrl(trimmedUrl) : undefined,
      sourcePlatform: isIg ? 'instagram' : 'upload'
    });
  };

  const tabs: Array<{ id: AddTab; label: string; icon: typeof Link2 }> = [
    { id: 'video', label: 'Link / Video', icon: Link2 },
    { id: 'paste', label: 'Paste Text', icon: ClipboardPaste },
    { id: 'manual', label: 'Manual', icon: FilePlus2 }
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-recipe-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto surface-canvas hairline-border rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 id="add-recipe-title" className="font-heading text-lg font-semibold text-ink">
            Add Recipe
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-muted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grouped Type Selector */}
        <div
          role="tablist"
          aria-label="Recipe import type"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl surface-subtle hairline-border"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`h-9 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                  active ? 'btn-primary' : 'text-muted hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Video Link or File */}
        {activeTab === 'video' && (
          <div className="space-y-3.5">
            <p className="text-xs text-muted leading-relaxed">
              {isOffline
                ? 'Connect to the internet to import a YouTube or Instagram recipe.'
                : 'Paste a YouTube or Instagram Reel link, or upload a cooking video.'}
            </p>

            <div className="relative">
              <Link2 className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => {
                  setVideoUrl(e.target.value);
                  if (videoError) setVideoError(null);
                }}
                placeholder="Paste YouTube or Reel URL..."
                className="w-full h-11 pl-9 pr-20 rounded-lg surface-subtle hairline-border text-sm text-ink placeholder:text-muted focus:outline-none focus:border-[var(--ink-primary)]"
              />
              {!videoUrl && (
                <button
                  type="button"
                  onClick={handlePasteVideoUrl}
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-7 px-2 rounded text-[11px] font-medium surface-canvas hairline-border text-muted hover:text-ink inline-flex items-center gap-1 shrink-0"
                >
                  <ClipboardPaste className="w-3 h-3 shrink-0" />
                  Paste
                </button>
              )}
              {videoUrl && (
                <button
                  type="button"
                  onClick={() => setVideoUrl('')}
                  aria-label="Clear URL"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-muted hover:text-ink"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {videoDuplicate ? (
              <div className="p-3 rounded-lg surface-subtle hairline-border flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink truncate">
                    Already in Vault: {videoDuplicate.recipe.title}
                  </p>
                  <p className="text-[11px] text-muted">Duplicate link detected</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExisting(videoDuplicate.id);
                  }}
                  className="h-8 px-3 rounded-lg btn-primary text-xs font-medium shrink-0"
                >
                  Open
                </button>
              </div>
            ) : videoUrl.trim() && detectedPlatform === 'instagram' && !apifyConfigured ? (
              <div className="p-3.5 rounded-xl surface-subtle hairline-border space-y-2.5">
                <p className="text-xs font-medium text-ink">Instagram Reel detected</p>
                <p className="text-[11px] text-muted leading-relaxed">
                  Download the Reel to your device and upload it below, or switch to the{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('paste')}
                    className="underline font-medium text-ink"
                  >
                    Paste Text
                  </button>{' '}
                  tab for the caption.
                </p>
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-10 px-3 rounded-lg btn-primary text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Reel Video (.mp4 / .mov)
                </button>
              </div>
            ) : (
              videoUrl.trim() && (
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={handleStartUrlImport}
                  className="w-full h-11 px-4 rounded-lg btn-primary text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  {detectedPlatform === 'youtube'
                    ? 'Import YouTube Recipe'
                    : detectedPlatform === 'instagram'
                      ? 'Import Instagram Recipe'
                      : 'Import Video Link'}
                </button>
              )
            )}

            {videoError && (
              <p className="text-xs text-red-600 dark:text-red-400">{videoError}</p>
            )}

            <div className="relative flex items-center py-1">
              <div className="flex-1 border-t border-[var(--border-hairline)]" />
              <span className="px-2.5 text-[11px] text-muted">or</span>
              <div className="flex-1 border-t border-[var(--border-hairline)]" />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              disabled={isOffline}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-10 py-2 px-4 rounded-lg btn-secondary text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Upload Video (up to 30 MB)</span>
              <span className="hidden sm:inline">
                Upload Video File (.mp4, .mov, .webm • up to 30 MB)
              </span>
            </button>
          </div>
        )}

        {/* Tab 2: Paste Recipe Text */}
        {activeTab === 'paste' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted">
                Paste from a caption, blog, or message.
              </p>
              <span className="text-[11px] text-muted">
                {isOffline ? 'Offline parser' : 'Auto-formats to .md'}
              </span>
            </div>

            <textarea
              value={pastedText}
              onChange={(e) => {
                setPastedText(e.target.value);
                if (pasteError) setPasteError(null);
              }}
              rows={5}
              placeholder="Paste ingredients and steps here..."
              className="w-full p-3 rounded-lg surface-subtle hairline-border text-sm text-ink placeholder:text-muted focus:outline-none focus:border-[var(--ink-primary)] resize-y leading-relaxed"
            />

            <div className="relative">
              <Link2 className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="url"
                value={pasteSourceUrl}
                onChange={(e) => setPasteSourceUrl(e.target.value)}
                placeholder="Optional Source URL (e.g. post link)"
                className="w-full h-10 pl-9 pr-3 rounded-lg surface-subtle hairline-border text-sm text-ink placeholder:text-muted focus:outline-none focus:border-[var(--ink-primary)]"
              />
            </div>

            {pasteDuplicate && (
              <div className="p-3 rounded-lg surface-subtle hairline-border flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink truncate">
                    Already in Vault: {pasteDuplicate.recipe.title}
                  </p>
                  <p className="text-[11px] text-muted">Duplicate link detected</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExisting(pasteDuplicate.id);
                  }}
                  className="h-8 px-3 rounded-lg btn-primary text-xs font-medium shrink-0"
                >
                  Open
                </button>
              </div>
            )}

            {pasteError && (
              <p className="text-xs text-red-600 dark:text-red-400">{pasteError}</p>
            )}

            <button
              type="button"
              onClick={handleConvertPaste}
              disabled={converting || !pastedText.trim()}
              className="w-full h-11 px-4 rounded-lg btn-primary text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {converting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Prepping recipe...
                </>
              ) : (
                <>
                  <ClipboardPaste className="w-4 h-4" />
                  Convert to Recipe
                </>
              )}
            </button>
          </div>
        )}

        {/* Tab 3: Create Manually */}
        {activeTab === 'manual' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl surface-subtle hairline-border space-y-1.5">
              <p className="text-sm font-medium text-ink">Start from a blank recipe</p>
              <p className="text-xs text-muted leading-relaxed">
                Write a recipe from scratch in the structured editor—ingredients, steps, prep and
                cook times, tags, and personal notes.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateManual();
              }}
              className="w-full h-11 px-4 rounded-lg btn-primary text-sm font-medium inline-flex items-center justify-center gap-2"
            >
              <FilePlus2 className="w-4 h-4" />
              Open Recipe Editor
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
