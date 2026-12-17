import { useEffect, useState } from 'react';

export type WakeLockMode = 'native' | 'fallback' | 'off';

// Minimal valid 1-frame silent MP4 data URI for iOS < 18.4 PWA wake-lock fallback
const SILENT_VIDEO_DATA_URI =
  'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAAAhmcmVlAAAuNm1kYXQAAAGzAQAAACthc29uAAAAAW1vb3YAAABsbXZoZAAAAADoZ0AA6GdAAABAAAAAABAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAR0dHJhawAAAFx0a2hkAAAAA+hnQADoZ0AAAQAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

export function useWakeLock(enabled: boolean): {
  active: boolean;
  mode: WakeLockMode;
} {
  const [active, setActive] = useState(false);
  const [mode, setMode] = useState<WakeLockMode>('off');

  useEffect(() => {
    if (!enabled || typeof document === 'undefined') {
      setActive(false);
      setMode('off');
      return;
    }

    let cancelled = false;
    let sentinel: WakeLockSentinel | null = null;
    let fallbackVideo: HTMLVideoElement | null = null;

    const startFallback = () => {
      if (cancelled || fallbackVideo) return;
      try {
        const video = document.createElement('video');
        video.setAttribute('playsinline', 'true');
        video.setAttribute('muted', 'true');
        video.muted = true;
        video.loop = true;
        video.src = SILENT_VIDEO_DATA_URI;
        video.style.position = 'fixed';
        video.style.width = '1px';
        video.style.height = '1px';
        video.style.opacity = '0.001';
        video.style.pointerEvents = 'none';
        video.style.bottom = '0';
        video.style.left = '0';
        document.body.appendChild(video);
        fallbackVideo = video;
        video
          .play()
          .then(() => {
            if (!cancelled) {
              setActive(true);
              setMode('fallback');
            }
          })
          .catch(() => {
            if (!cancelled) {
              setActive(false);
              setMode('off');
            }
          });
      } catch {
        setActive(false);
        setMode('off');
      }
    };

    const acquire = async () => {
      if (cancelled) return;
      const wl = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
      if (wl && typeof wl.request === 'function') {
        try {
          sentinel = await wl.request('screen');
          if (cancelled) {
            await sentinel.release().catch(() => {});
            return;
          }
          setActive(true);
          setMode('native');
          sentinel.addEventListener('release', () => {
            if (!cancelled && document.visibilityState === 'hidden') {
              setActive(false);
            }
          });
          return;
        } catch {
          // Fall through to silent video fallback (e.g. older iOS PWA)
        }
      }
      startFallback();
    };

    acquire();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && enabled && !cancelled) {
        acquire();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (sentinel) {
        sentinel.release().catch(() => {});
        sentinel = null;
      }
      if (fallbackVideo) {
        fallbackVideo.pause();
        fallbackVideo.remove();
        fallbackVideo = null;
      }
      setActive(false);
      setMode('off');
    };
  }, [enabled]);

  return { active, mode };
}
