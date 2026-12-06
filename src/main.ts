import './styles.css';
import { GameEngine } from './game/GameEngine';
import { platformBridge } from './mobile/PlatformBridge';

function playSplashSequence(onComplete: () => void): void {
  const splashGame = document.getElementById('splash-game')!;
  const splashF7 = document.getElementById('splash-f7')!;
  const bar = document.getElementById('loading-bar-fill')!;
  const video = document.getElementById('f7-splash-video') as HTMLVideoElement;
  const fallback = document.getElementById('f7-splash-fallback')!;

  let phase: 1 | 2 | 3 = 1;
  let timer1: number | undefined;
  let timer2: number | undefined;
  let watchdog: number | undefined;

  const clearTimers = () => {
    if (timer1) clearTimeout(timer1);
    if (timer2) clearTimeout(timer2);
    if (watchdog) clearTimeout(watchdog);
  };

  const finishAll = () => {
    if (phase === 3) return;
    phase = 3;
    clearTimers();
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // ignore
    }
    splashGame.classList.add('hidden');
    splashF7.classList.add('splash-fade-out');
    setTimeout(() => {
      splashF7.classList.add('hidden');
      onComplete();
    }, 240);
  };

  const startF7Splash = () => {
    if (phase !== 1) return;
    phase = 2;
    if (timer1) clearTimeout(timer1);
    splashGame.classList.add('splash-fade-out');
    setTimeout(() => splashGame.classList.add('hidden'), 220);

    splashF7.classList.remove('hidden');

    // Attach tap-to-skip cleanly after 350ms grace delay so tapping Splash #1 never double-skips Splash #2
    setTimeout(() => {
      if (phase === 2) {
        splashF7.addEventListener('pointerdown', finishAll, { once: true });
      }
    }, 350);

    let fellBack = false;
    const showFallback = () => {
      if (fellBack || phase !== 2) return;
      fellBack = true;
      if (watchdog) clearTimeout(watchdog);
      video.classList.add('hidden');
      fallback.classList.remove('hidden');
      if (timer2) clearTimeout(timer2);
      timer2 = window.setTimeout(finishAll, 1600);
    };

    const isPortrait = window.innerHeight >= window.innerWidth;
    video.muted = true;
    video.playsInline = true;
    video.removeAttribute('poster');
    video.src = isPortrait ? './brand/f7_splash_portrait.mp4' : './brand/f7_splash_landscape.mp4';
    video.onended = finishAll;
    video.onerror = showFallback;
    video.onstalled = () => {
      if (video.currentTime < 0.05) showFallback();
    };
    video.load();

    // Watchdog: if Android WebView hasn't started advancing frames within 750ms, show F7 mark fallback cleanly
    watchdog = window.setTimeout(() => {
      if (phase === 2 && !fellBack && video.currentTime < 0.05) {
        showFallback();
      }
    }, 750);

    // Hard safety cap so Splash #2 can NEVER get stuck under any condition
    timer2 = window.setTimeout(finishAll, 3800);

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(showFallback);
    }
  };

  splashGame.addEventListener('pointerdown', startF7Splash, { once: true });

  // Splash #1: Grime & Gleam 3D starts IMMEDIATELY (never blocked by AdMob/network init!)
  requestAnimationFrame(() => {
    bar.style.width = '100%';
  });
  timer1 = window.setTimeout(startF7Splash, 1450);
}

function bootstrap(): void {
  const bar = document.getElementById('loading-bar-fill')!;
  // Immediately kick off smooth visual progress so Splash #1 NEVER appears frozen while WebGL warms up!
  requestAnimationFrame(() => {
    bar.style.width = '58%';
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

      playSplashSequence(() => {
        void initPromise.finally(() => {
          engine.onSplashFinished();
        });
      });
    }, 60);
  });
}

bootstrap();
