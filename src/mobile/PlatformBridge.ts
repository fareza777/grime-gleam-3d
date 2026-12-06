import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';
import { adMobService } from './AdMobService';
import { PLAYSTORE_CONFIG } from './PlayStoreConfig';

class PlatformBridge {
  private backHandler: (() => boolean) | null = null;

  public bindAudioLifecycle(onPause: () => void, onResume: () => void): void {
    adMobService.bindAudioLifecycle(onPause, onResume);
  }

  public setBackButtonHandler(handler: () => boolean): void {
    this.backHandler = handler;
  }

  public async init(adsRemoved: boolean): Promise<void> {
    await adMobService.init(adsRemoved);

    if (!Capacitor.isNativePlatform()) return;

    try {
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setStyle({ style: Style.Light });
      await StatusBar.setBackgroundColor({ color: '#F5EFE4' });
    } catch {
      // ignore
    }

    try {
      await App.addListener('backButton', () => {
        const handled = this.backHandler?.() ?? false;
        if (!handled) {
          void App.minimizeApp();
        }
      });
    } catch {
      // ignore
    }
  }

  public setAdsRemoved(removed: boolean): void {
    adMobService.setAdsRemoved(removed);
  }

  public showBanner(): void {
    void adMobService.showBanner();
  }

  public hideBanner(): void {
    void adMobService.hideBanner();
  }

  public async requestInterstitialAd(): Promise<void> {
    await adMobService.showInterstitial();
  }

  public async requestRewardedAd(): Promise<boolean> {
    return adMobService.showRewarded();
  }

  public async hapticTap(heavy = false): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await Haptics.impact({ style: heavy ? ImpactStyle.Medium : ImpactStyle.Light });
    } catch {
      // ignore
    }
  }

  public async shareApp(contractsCompleted: number): Promise<void> {
    const text =
      contractsCompleted > 0
        ? `I've restored ${contractsCompleted} antique 3D relics in Grime & Gleam 3D by F7 Developer! Try power-washing mud and rust into mirror shine:`
        : `Relax and restore forgotten 3D antiques in Grime & Gleam 3D by F7 Developer!`;

    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({
          title: PLAYSTORE_CONFIG.appName,
          text,
          url: PLAYSTORE_CONFIG.playStoreUrl,
          dialogTitle: 'Share Grime & Gleam 3D',
        });
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: PLAYSTORE_CONFIG.appName,
          text,
          url: PLAYSTORE_CONFIG.playStoreUrl,
        });
        return;
      }
      await navigator.clipboard?.writeText(`${text} ${PLAYSTORE_CONFIG.playStoreUrl}`);
      window.alert('Share link copied to clipboard!');
    } catch {
      // user cancelled share dialog
    }
  }

  public rateApp(): void {
    if (Capacitor.isNativePlatform()) {
      window.open(PLAYSTORE_CONFIG.marketUri, '_system');
    } else {
      window.open(PLAYSTORE_CONFIG.playStoreUrl, '_blank', 'noopener,noreferrer');
    }
  }

  public saveData(key: string, json: string): void {
    try {
      localStorage.setItem(key, json);
    } catch {
      // ignore
    }
    if (Capacitor.isNativePlatform()) {
      void Preferences.set({ key, value: json }).catch(() => {});
    }
  }

  public loadData(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  public async hydrateFromNativeStorage(key: string): Promise<string | null> {
    if (!Capacitor.isNativePlatform()) return null;
    try {
      const { value } = await Preferences.get({ key });
      if (value) {
        localStorage.setItem(key, value);
        return value;
      }
    } catch {
      // ignore
    }
    return null;
  }

  public removeData(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
    if (Capacitor.isNativePlatform()) {
      void Preferences.remove({ key }).catch(() => {});
    }
  }
}

export const platformBridge = new PlatformBridge();
