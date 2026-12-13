// Android の Googleマップ用 API キーは環境変数 GOOGLE_MAPS_API_KEY から渡す（リポジトリに書かない）
// iOS は Appleマップを使うためキー不要
module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...config.plugins,
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY ?? '' }],
  ],
});
