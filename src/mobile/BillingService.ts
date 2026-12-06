import { Capacitor } from '@capacitor/core';
import { PLAYSTORE_CONFIG } from './PlayStoreConfig';

interface NativeF7Billing {
  purchaseRemoveAds: (sku: string) => void;
  restorePurchases: (sku: string) => void;
}

declare global {
  interface Window {
    F7Billing?: NativeF7Billing;
    __onF7BillingResult?: (success: boolean, message?: string) => void;
  }
}

export interface PurchaseResult {
  success: boolean;
  message: string;
}

/**
 * Google Play Billing bridge for Remove Ads IAP (USD 4.99).
 * Uses native Android Google Play BillingClient via window.F7Billing when installed from Play Store,
 * with a clean interactive confirmation fallback in web/local preview builds.
 */
class BillingService {
  public readonly sku = PLAYSTORE_CONFIG.iap.removeAdsSku;
  public readonly priceDisplay = PLAYSTORE_CONFIG.iap.removeAdsPriceDisplay;

  public purchaseRemoveAds(): Promise<PurchaseResult> {
    return new Promise((resolve) => {
      if (Capacitor.isNativePlatform() && window.F7Billing) {
        const timeout = setTimeout(() => {
          window.__onF7BillingResult = undefined;
          resolve({ success: false, message: 'Google Play Billing timed out. Please try again.' });
        }, 30000);

        window.__onF7BillingResult = (success: boolean, message?: string) => {
          clearTimeout(timeout);
          window.__onF7BillingResult = undefined;
          resolve({
            success,
            message: message ?? (success ? 'Remove Ads activated! Thank you for supporting F7 Developer.' : 'Purchase cancelled.'),
          });
        };

        try {
          window.F7Billing.purchaseRemoveAds(this.sku);
          return;
        } catch {
          clearTimeout(timeout);
          window.__onF7BillingResult = undefined;
        }
      }

      // Clean preview/dev confirmation dialog when running outside Google Play Billing environment
      const confirmed = window.confirm(
        `Remove Ads (${this.priceDisplay} USD)\n\nPermanently remove all Banner and Interstitial ads in Grime & Gleam 3D.\n\nProceed with purchase?`
      );
      if (confirmed) {
        resolve({
          success: true,
          message: 'Remove Ads activated! Banner and Interstitial ads are now permanently disabled.',
        });
      } else {
        resolve({ success: false, message: 'Purchase cancelled.' });
      }
    });
  }

  public restorePurchases(alreadyOwned: boolean): Promise<PurchaseResult> {
    return new Promise((resolve) => {
      if (Capacitor.isNativePlatform() && window.F7Billing) {
        const timeout = setTimeout(() => {
          window.__onF7BillingResult = undefined;
          resolve({
            success: alreadyOwned,
            message: alreadyOwned ? 'Remove Ads purchase restored!' : 'No previous Remove Ads purchase found.',
          });
        }, 12000);

        window.__onF7BillingResult = (success: boolean, message?: string) => {
          clearTimeout(timeout);
          window.__onF7BillingResult = undefined;
          resolve({
            success: success || alreadyOwned,
            message:
              message ??
              (success || alreadyOwned
                ? 'Remove Ads purchase restored!'
                : 'No previous Remove Ads purchase found on this Google account.'),
          });
        };

        try {
          window.F7Billing.restorePurchases(this.sku);
          return;
        } catch {
          clearTimeout(timeout);
          window.__onF7BillingResult = undefined;
        }
      }

      resolve({
        success: alreadyOwned,
        message: alreadyOwned
          ? 'Remove Ads entitlement is active on this device.'
          : 'No prior Remove Ads purchase found.',
      });
    });
  }
}

export const billingService = new BillingService();
