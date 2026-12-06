import './styles.css';
import { GameEngine } from './game/GameEngine';
import { platformBridge } from './mobile/PlatformBridge';

function playSplashSequence(onRevealUnderneath: () => Promise<void>): void {
  const splashGame = document.getElementById('splash-game')!;
  const splashF7 = document.getElementById('splash-f7')!;
  const bar = document.getElementById('loading-bar-fill')!;
  const video = document.getElementById('f7-splash-video') as HTMLVideoElement;
  const fallback = document.getElementById('f7-splash-fallback')!;

  let phase: 1 | 2 | 3 = 1;
  let timer1: number | undefined;
  let timer2: number | undefined;
  let startWatchdog: number | undefined;
  let blobUrl: string | null = null;

  const clearTimers = () => {
    if (timer1) clearTimeout(timer1);
    if (timer2) clearTimeout(timer2);
    if (startWatchdog) clearTimeout(startWatchdog);
  };

  // Preload the entire official silent F7 splash video into RAM as a Blob URL during Splash #1.
  // Prefer VP9 .webm (native Chromium decoder — immune to MediaTek H.264 WebView stalls!) with .mp4 fallback.
  const isPortrait = window.innerHeight >= window.innerWidth;
  const supportsWebm = video.canPlayType('video/webm; codecs="vp9"') !== '' || video.canPlayType('video/webm') !== '';
  const ext = supportsWebm ? 'webm' : 'mp4';
  const videoPath = isPortrait ? `./brand/f7_splash_portrait.${ext}` : `./brand/f7_splash_landscape.${ext}`;
  const blobReady: Promise<string> = fetch(videoPath)
    .then((r) => {
      if (!r.ok) throw new Error('fetch failed');
      return r.blob();
    })
    .then((b) => {
      blobUrl = URL.createObjectURL(b);
      return blobUrl;
    })
    .catch(() => videoPath);

  const finishAll = () => {
    if (phase === 3) return;
    phase = 3;
    clearTimers();
    // Keep Splash #2 (#07060C) covering the screen while Title Screen & first 3D frame render underneath
    // so there is NEVER a blank gray/blue flash between Splash #2 and Title Screen!
    void onRevealUnderneath().finally(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          try {
            video.pause();
            video.removeAttribute('src');
            video.load();
          } catch {
            // ignore
          }
          if (blobUrl) {
            URL.revokeObjectURL(blobUrl);
            blobUrl = null;
          }
          splashGame.classList.add('hidden');
          splashF7.classList.add('splash-fade-out');
          setTimeout(() => {
            splashF7.classList.add('hidden');
          }, 280);
        });
      });
    });
  };

  const startF7Splash = () => {
    if (phase !== 1) return;
    phase = 2;
    if (timer1) clearTimeout(timer1);

    // Reveal Splash #2 solid #07060C underneath FIRST, then fade out Splash #1 smoothly (zero gap!)
    splashF7.classList.remove('hidden');
    splashGame.classList.add('splash-fade-out');
    setTimeout(() => splashGame.classList.add('hidden'), 240);

    // Tap-to-skip after grace delay so tapping Splash #1 never double-skips Splash #2
    setTimeout(() => {
      if (phase === 2) {
        splashF7.addEventListener('pointerdown', finishAll, { once: true });
      }
    }, 600);

    let fellBack = false;
    let playbackStarted = false;

    const showFallback = () => {
      if (fellBack || phase !== 2) return;
      fellBack = true;
      clearTimers();
      video.classList.add('hidden');
      fallback.classList.remove('hidden');
      timer2 = window.setTimeout(finishAll, 2200);
    };

    const onPlaybackStarted = () => {
      if (playbackStarted || phase !== 2 || fellBack) return;
      playbackStarted = true;
      if (startWatchdog) clearTimeout(startWatchdog);
      video.classList.add('f7-video-ready');
      // Full 4.0s video + 2.2s generous safety margin so onended ALWAYS fires naturally at 4.00s!
      if (timer2) clearTimeout(timer2);
      timer2 = window.setTimeout(finishAll, 6200);
    };

    video.muted = true;
    video.playsInline = true;
    video.loop = false;
    video.classList.remove('f7-video-ready');
    video.onplaying = onPlaybackStarted;
    video.ontimeupdate = () => {
      if (video.currentTime > 0.03) onPlaybackStarted();
    };
    video.onended = () => {
      // Guard against any spurious premature ended event before the 4.0s ident finishes
      if (video.currentTime >= 3.2 || video.duration <= 0) {
        finishAll();
      } else {
        showFallback();
      }
    };
    video.onerror = showFallback;

    startWatchdog = window.setTimeout(() => {
      if (phase === 2 && !playbackStarted && !fellBack) {
        showFallback();
      }
    }, 3000);

    void blobReady.then((resolvedSrc) => {
      if (phase !== 2 || fellBack) return;
      video.src = resolvedSrc;
      video.load();
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(showFallback);
      }
    });
  };

  splashGame.addEventListener('pointerdown', startF7Splash, { once: true });

  // Splash #1 finishes smoothly to 100%, then transitions cleanly into Splash #2 (F7 Developer)
  requestAnimationFrame(() => {
    bar.style.width = '100%';
  });
  timer1 = window.setTimeout(startF7Splash, 1450);
}

function bootstrap(): void {
  const bar = document.getElementById('loading-bar-fill')!;
  requestAnimationFrame(() => {
    bar.style.width = '55%';
    setTimeout(() => {
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      const engine = new GameEngine(canvas);

      const initPromise = (async () => {
        try {
          await engine.hydrateNativeSave();
        } catch {
          // ignore
        }
        try {
          await Promise.race([
            platformBridge.init(engine.isAdsRemoved()),
            new Promise<void>((resolve) => setTimeout(resolve, 2500)),
          ]);
        } catch {
          // ignore
        }
      })();

      playSplashSequence(async () => {
        await initPromise;
        engine.onSplashFinished();
      });
    }, 50);
  });
}

bootstrap();
