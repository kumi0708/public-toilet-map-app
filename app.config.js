// Android の Googleマップ用 API キーは環境変数 GOOGLE_MAPS_API_KEY から渡す（リポジトリに書かない）
// iOS は Appleマップを使うためキー不要
const admob = require('./admob.json');
const skAdNetworkItems = require('./plugins/skAdNetworks');

// アプリ ID がないと広告 SDK が起動時に落ちるため、未設定の間は Google のサンプル ID を入れる
const SAMPLE = {
  ios: 'ca-app-pub-3940256099942544~1458002511',
  android: 'ca-app-pub-3940256099942544~3347511713',
};

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...config.plugins,
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY ?? '' }],
    [
      'react-native-google-mobile-ads',
      {
        iosAppId: admob.ios.appId || SAMPLE.ios,
        androidAppId: admob.android.appId || SAMPLE.android,
        // 同意を確認するまで計測を始めない
        delayAppMeasurementInit: true,
        skAdNetworkItems,
      },
    ],
    [
      'expo-tracking-transparency',
      {
        userTrackingPermission:
          '許可すると、あなたに合った広告が表示されやすくなります。許可しなくても、アプリはすべての機能を使えます。',
      },
    ],
    'expo-iap',
    './plugins/withAdsLocationOff',
  ],
});
