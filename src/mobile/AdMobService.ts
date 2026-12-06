import { Capacitor } from '@capacitor/core';
import {
  AdMob,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  InterstitialAdPluginEvents,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import { PLAYSTORE_CONFIG } from './PlayStoreConfig';

class AdMobService {
  private initialized = false;
  private bannerVisible = false;
  private adsRemoved = false;
  private lastInterstitialAt = 0;
  private isAdShowing = false;
  private onPauseAudio: (() => void) | null = null;
  private onResumeAudio: (() => void) | null = null;

  public bindAudioLifecycle(onPause: () => void, onResume: () => void): void {
    this.onPauseAudio = onPause;
    this.onResumeAudio = onResume;
  }

  public setAdsRemoved(removed: boolean): void {
    this.adsRemoved = removed;
    if (removed) {
      void this.hideBanner();
    }
  }

  public async init(adsRemoved: boolean): Promise<void> {
    this.adsRemoved = adsRemoved;
    if (this.initialized) return;
    this.initialized = true;

    if (!Capacitor.isNativePlatform()) {
      return;
    }

    try {
      await AdMob.initialize({
        testingDevices: [...PLAYSTORE_CONFIG.admob.testingDevices],
        initializeForTesting: PLAYSTORE_CONFIG.admob.initializeForTesting,
      });

      if (!this.adsRemoved) {
        void this.prepareInterstitial();
      }
      void this.prepareRewarded();
    } catch {
      // AdMob unavailable — degrade gracefully without blocking gameplay
    }
  }

  private orientationBound = false;
  private resizeTimer: number | null = null;

  public async showBanner(): Promise<void> {
    if (this.adsRemoved || this.bannerVisible) return;
    if (!Capacitor.isNativePlatform()) {
      // Reserve clean banner-safe spacing preview on native only
      return;
    }

    if (!this.orientationBound) {
      this.orientationBound = true;
      const refreshOnRotate = () => {
        if (!this.bannerVisible || this.adsRemoved) return;
        if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
        this.resizeTimer = window.setTimeout(() => {
          this.resizeTimer = null;
          void this.refreshBannerForOrientation();
        }, 280);
      };
      window.addEventListener('orientationchange', refreshOnRotate);
    }

    try {
      await AdMob.addListener(BannerAdPluginEvents.SizeChanged, (info) => {
        if (info && info.height > 0) {
          document.documentElement.style.setProperty('--ad-banner-height', `${info.height + 6}px`);
        }
      });

      await AdMob.showBanner({
        adId: PLAYSTORE_CONFIG.admob.bannerId,
        adSize: BannerAdSize.BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        margin: 0,
        isTesting: PLAYSTORE_CONFIG.admob.initializeForTesting,
      });
      this.bannerVisible = true;
      document.documentElement.style.setProperty('--ad-banner-height', '58px');
      document.body.classList.add('has-ad-banner');
    } catch {
      this.bannerVisible = false;
    }
  }

  private async refreshBannerForOrientation(): Promise<void> {
    if (this.adsRemoved || !this.bannerVisible || !Capacitor.isNativePlatform()) return;
    try {
      await AdMob.removeBanner();
      await AdMob.showBanner({
        adId: PLAYSTORE_CONFIG.admob.bannerId,
        adSize: BannerAdSize.BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        margin: 0,
        isTesting: PLAYSTORE_CONFIG.admob.initializeForTesting,
      });
    } catch {
      // ignore
    }
  }

  public async hideBanner(): Promise<void> {
    document.body.classList.remove('has-ad-banner');
    if (!this.bannerVisible) return;
    this.bannerVisible = false;
    if (!Capacitor.isNativePlatform()) return;

    try {
      await AdMob.removeBanner();
    } catch {
      // ignore
    }
  }

  private async prepareInterstitial(): Promise<void> {
    if (this.adsRemoved || !Capacitor.isNativePlatform()) return;
    try {
      await AdMob.prepareInterstitial({
        adId: PLAYSTORE_CONFIG.admob.interstitialId,
        isTesting: PLAYSTORE_CONFIG.admob.initializeForTesting,
      });
    } catch {
      // ignore
    }
  }

  public async showInterstitial(): Promise<void> {
    if (this.adsRemoved || this.isAdShowing) return;
    const now = Date.now();
    if (now - this.lastInterstitialAt < PLAYSTORE_CONFIG.admob.minInterstitialIntervalMs) {
      return;
    }
    if (!Capacitor.isNativePlatform()) {
      this.lastInterstitialAt = now;
      return;
    }

    this.isAdShowing = true;
    this.onPauseAudio?.();
    try {
      await new Promise<void>(async (resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const safety = setTimeout(finish, 9000);
        const h1 = await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => {
          clearTimeout(safety);
          void h1.remove();
          void h2.remove();
          finish();
        });
        const h2 = await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => {
          clearTimeout(safety);
          void h1.remove();
          void h2.remove();
          finish();
        });
        try {
          await AdMob.showInterstitial();
          this.lastInterstitialAt = Date.now();
        } catch {
          clearTimeout(safety);
          void h1.remove();
          void h2.remove();
          finish();
        }
      });
    } finally {
      this.isAdShowing = false;
      this.onResumeAudio?.();
      void this.prepareInterstitial();
    }
  }

  private async prepareRewarded(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await AdMob.prepareRewardVideoAd({
        adId: PLAYSTORE_CONFIG.admob.rewardedId,
        isTesting: PLAYSTORE_CONFIG.admob.initializeForTesting,
      });
    } catch {
      // ignore
    }
  }

  public async showRewarded(): Promise<boolean> {
    if (this.isAdShowing) return false;
    if (!Capacitor.isNativePlatform()) {
      // Web preview: grant reward cleanly for QA testing
      return true;
    }

    this.isAdShowing = true;
    this.onPauseAudio?.();
    let earned = false;

    try {
      await new Promise<void>(async (resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const safety = setTimeout(finish, 15000);
        const hReward = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
          earned = true;
        });
        const hDismiss = await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
          clearTimeout(safety);
          void hReward.remove();
          void hDismiss.remove();
          void hFail.remove();
          finish();
        });
        const hFail = await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => {
          clearTimeout(safety);
          void hReward.remove();
          void hDismiss.remove();
          void hFail.remove();
          finish();
        });

        try {
          await AdMob.showRewardVideoAd();
        } catch {
          clearTimeout(safety);
          void hReward.remove();
          void hDismiss.remove();
          void hFail.remove();
          finish();
        }
      });
    } finally {
      this.isAdShowing = false;
      this.onResumeAudio?.();
      void this.prepareRewarded();
    }

    return earned;
  }
}

export const adMobService = new AdMobService();
