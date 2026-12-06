export const PLAYSTORE_CONFIG = {
  appName: 'Grime & Gleam 3D',
  appId: 'com.f7developer.grimegleam3d',
  version: '1.0.0',
  developerName: 'F7 Developer',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=com.f7developer.grimegleam3d',
  marketUri: 'market://details?id=com.f7developer.grimegleam3d',
  supportEmail: 'support@f7developer.com',

  // Google Play In-App Purchase — Remove Ads (USD 4.99)
  iap: {
    removeAdsSku: 'com.f7developer.grimegleam3d.remove_ads',
    removeAdsPriceDisplay: '$4.99',
    removeAdsPriceUsd: 4.99,
  },

  // AdMob Configuration (Google Official Test IDs — swap with live AdMob IDs before Play Console production release)
  admob: {
    testingDevices: [] as string[],
    initializeForTesting: true,
    androidAppId: 'ca-app-pub-3940256099942544~3347511713',
    bannerId: 'ca-app-pub-3940256099942544/6300978111',
    interstitialId: 'ca-app-pub-3940256099942544/1033173712',
    rewardedId: 'ca-app-pub-3940256099942544/5224354917',
    minInterstitialIntervalMs: 90_000,
  },
} as const;
