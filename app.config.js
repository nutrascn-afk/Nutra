const testAndroidAppId = 'ca-app-pub-3940256099942544~3347511713';
const testIosAppId = 'ca-app-pub-3940256099942544~1458002511';

module.exports = ({ config }) => {
  const androidAppId = process.env.ADMOB_ANDROID_APP_ID;
  const iosAppId = process.env.ADMOB_IOS_APP_ID;
  const androidAppOpenUnitId = process.env.ADMOB_ANDROID_APP_OPEN_UNIT_ID;
  const iosAppOpenUnitId = process.env.ADMOB_IOS_APP_OPEN_UNIT_ID;
  const androidInterstitialUnitId = process.env.ADMOB_ANDROID_INTERSTITIAL_UNIT_ID;
  const iosInterstitialUnitId = process.env.ADMOB_IOS_INTERSTITIAL_UNIT_ID;
  const isProductionBuild = process.env.EAS_BUILD_PROFILE === 'production';

  if (isProductionBuild && (!androidAppId || !iosAppId || !androidAppOpenUnitId || !iosAppOpenUnitId || !androidInterstitialUnitId || !iosInterstitialUnitId)) {
    throw new Error('Configura los IDs de aplicación y de anuncios de AdMob para iOS y Android en Expo antes de crear la versión de producción.');
  }

  const plugins = (config.plugins || []).filter((plugin) => (
    (Array.isArray(plugin) ? plugin[0] : plugin) !== 'react-native-google-mobile-ads'
  ));

  return {
    ...config,
    extra: {
      ...config.extra,
      admobAds: {
        androidAppOpenUnitId: androidAppOpenUnitId || 'ca-app-pub-3940256099942544/9257395921',
        iosAppOpenUnitId: iosAppOpenUnitId || 'ca-app-pub-3940256099942544/5575463023',
        androidInterstitialUnitId: androidInterstitialUnitId || 'ca-app-pub-3940256099942544/1033173712',
        iosInterstitialUnitId: iosInterstitialUnitId || 'ca-app-pub-3940256099942544/4411468910',
      },
    },
    plugins: [
      ...plugins,
      [
        'react-native-google-mobile-ads',
        {
          androidAppId: androidAppId || testAndroidAppId,
          iosAppId: iosAppId || testIosAppId,
          delayAppMeasurementInit: true,
        },
      ],
    ],
  };
};
