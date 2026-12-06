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

  const finishAll = () => {
    if (phase === 3) return;
    phase = 3;
    if (timer1) clearTimeout(timer1);
    if (timer2) clearTimeout(timer2);
    try {
      video.pause();
    } catch {
      // ignore
    }
    splashGame.classList.add('hidden');
    splashF7.classList.add('splash-fade-out');
    setTimeout(() => {
      splashF7.classList.add('hidden');
      onComplete();
    }, 260);
  };

  const startF7Splash = () => {
    if (phase !== 1) return;
    phase = 2;
    if (timer1) clearTimeout(timer1);
    splashGame.classList.add('splash-fade-out');
    setTimeout(() => splashGame.classList.add('hidden'), 220);

    splashF7.classList.remove('hidden');

    // Attach tap-to-skip after 400ms grace delay so tapping Splash #1 never double-skips Splash #2
    setTimeout(() => {
      if (phase === 2) {
        splashF7.addEventListener('click', finishAll, { once: true });
      }
    }, 400);

    const isPortrait = window.innerHeight > window.innerWidth;
    video.muted = true;
    video.playsInline = true;
    video.src = isPortrait ? './brand/f7_splash_portrait.mp4' : './brand/f7_splash_landscape.mp4';
    video.load();

    let fellBack = false;
    const showFallback = () => {
      if (fellBack || phase !== 2) return;
      fellBack = true;
      video.classList.add('hidden');
      fallback.classList.remove('hidden');
      if (timer2) clearTimeout(timer2);
      timer2 = window.setTimeout(finishAll, 2100);
    };

    video.onended = finishAll;
    video.onerror = showFallback;
    timer2 = window.setTimeout(finishAll, 4600);

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(showFallback);
    }
  };

  splashGame.addEventListener('click', startF7Splash, { once: true });

  // Splash #1: Grime & Gleam 3D (1.65s smooth progress -> Splash #2: F7 Developer Brand Ident)
  requestAnimationFrame(() => {
    bar.style.width = '100%';
  });
  timer1 = window.setTimeout(startF7Splash, 1650);
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const engine = new GameEngine(canvas);

  await engine.hydrateNativeSave();
  await platformBridge.init(engine.isAdsRemoved());

  playSplashSequence(() => {
    engine.onSplashFinished();
  });
}

void bootstrap();
