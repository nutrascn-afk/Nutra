import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname } from 'expo-router';
import Constants, { AppOwnership } from 'expo-constants';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import type { AppOpenAd as AppOpenAdInstance, InterstitialAd as InterstitialAdInstance } from 'react-native-google-mobile-ads';

const APP_OPEN_SHOWN_KEY = '@nutra/ads/app-open-date';
const INTERSTITIAL_SHOWN_KEY = '@nutra/ads/transition-date';
const APP_OPEN_DELAY_MS = 5_200;
const INTERSTITIAL_MIN_SESSION_MS = 3 * 60 * 1_000;
const REQUEST_OPTIONS = { requestNonPersonalizedAdsOnly: true };

type AdUnitIds = {
  androidAppOpenUnitId?: string;
  iosAppOpenUnitId?: string;
  androidInterstitialUnitId?: string;
  iosInterstitialUnitId?: string;
};

function localDateKey() {
  const date = new Date();
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function loadAdsSdk() {
  if (Platform.OS === 'web' || Constants.appOwnership === AppOwnership.Expo) return null;
  try {
    // Load only in native builds so Expo Go and web never initialize a missing native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-google-mobile-ads') as typeof import('react-native-google-mobile-ads');
  } catch {
    return null;
  }
}

/** Native, dismissible ads; skipped automatically on web and in Expo Go. */
export function DailyAds() {
  const pathname = usePathname();
  const mountedAt = useRef(0);
  const lastPath = useRef<string | null>(null);
  const routeChanges = useRef(0);
  const interstitialShown = useRef(false);
  const openingAd = useRef<AppOpenAdInstance | null>(null);
  const transitionAd = useRef<InterstitialAdInstance | null>(null);

  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);

  useEffect(() => {
    const sdk = loadAdsSdk();
    if (!sdk) return;
    const adIds = Constants.expoConfig?.extra?.admobAds as AdUnitIds | undefined;
    const isIos = Platform.OS === 'ios';
    const appOpenUnitId = isIos ? adIds?.iosAppOpenUnitId : adIds?.androidAppOpenUnitId;
    const interstitialUnitId = isIos ? adIds?.iosInterstitialUnitId : adIds?.androidInterstitialUnitId;
    if (!appOpenUnitId || !interstitialUnitId) return;

    let active = true;
    let openTimer: ReturnType<typeof setTimeout> | undefined;
    const subscriptions: (() => void)[] = [];

    void (async () => {
      try {
        const consent = await sdk.AdsConsent.gatherConsent();
        if (!active || !consent.canRequestAds) return;

        await sdk.default().initialize();
        if (!active) return;

        const today = localDateKey();
        const openAlreadyShown = (await AsyncStorage.getItem(APP_OPEN_SHOWN_KEY)) === today;
        if (!active) return;

        const appOpen = sdk.AppOpenAd.createForAdRequest(appOpenUnitId, REQUEST_OPTIONS);
        const interstitial = sdk.InterstitialAd.createForAdRequest(interstitialUnitId, REQUEST_OPTIONS);
        openingAd.current = appOpen;
        transitionAd.current = interstitial;

        subscriptions.push(appOpen.addAdEventListener(sdk.AdEventType.LOADED, () => {
          if (openAlreadyShown) return;
          const wait = Math.max(0, mountedAt.current + APP_OPEN_DELAY_MS - Date.now());
          openTimer = setTimeout(() => {
            if (!active || AppState.currentState !== 'active' || !appOpen.loaded) return;
            void AsyncStorage.setItem(APP_OPEN_SHOWN_KEY, today)
              .then(() => appOpen.show())
              .catch(() => undefined);
          }, wait);
        }));
        subscriptions.push(interstitial.addAdEventListener(sdk.AdEventType.CLOSED, () => {
          interstitialShown.current = true;
        }));

        appOpen.load();
        interstitial.load();
      } catch {
        // Ads are optional; a network, consent or SDK issue must never block Nutra.
      }
    })();

    return () => {
      active = false;
      if (openTimer) clearTimeout(openTimer);
      subscriptions.forEach((unsubscribe) => unsubscribe());
      openingAd.current?.destroy();
      transitionAd.current?.destroy();
      openingAd.current = null;
      transitionAd.current = null;
    };
  }, []);

  useEffect(() => {
    if (lastPath.current === null) {
      lastPath.current = pathname;
      return;
    }
    if (pathname === lastPath.current) return;
    lastPath.current = pathname;
    routeChanges.current += 1;

    if (
      routeChanges.current < 2 ||
      Date.now() - mountedAt.current < INTERSTITIAL_MIN_SESSION_MS ||
      interstitialShown.current
    ) return;

    void (async () => {
      const ad = transitionAd.current;
      if (!ad?.loaded) return;
      const today = localDateKey();
      if ((await AsyncStorage.getItem(INTERSTITIAL_SHOWN_KEY)) === today) return;
      await AsyncStorage.setItem(INTERSTITIAL_SHOWN_KEY, today);
      try {
        await ad.show();
        interstitialShown.current = true;
      } catch {
        await AsyncStorage.removeItem(INTERSTITIAL_SHOWN_KEY).catch(() => undefined);
      }
    })();
  }, [pathname]);

  return null;
}
