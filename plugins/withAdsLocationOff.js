// 広告 SDK が、おおよその位置情報を自動で集めるのを止める（iOS）。
// Google Mobile Ads SDK 13.12 以降は、位置情報が許可されていると初期状態で集めるため、
// 「位置情報は外部へ送信しない」という約束を守るにはネイティブ側で切る必要がある。
// https://developers.google.com/admob/ios/targeting#collect_coarse_location
const { withAppDelegate } = require('expo/config-plugins');

const IMPORT = 'import GoogleMobileAds';
const LINE = 'MobileAds.shared.requestConfiguration.coarseLocationCollectionEnabled = false';
const ANCHOR = /(didFinishLaunchingWithOptions launchOptions:[^{]*\{\n)/;

module.exports = (config) =>
  withAppDelegate(config, (c) => {
    let src = c.modResults.contents;
    if (src.includes(LINE)) return c;
    // 差し込めないまま気づかずに出荷しないよう、見つからなければビルドを止める
    if (c.modResults.language !== 'swift' || !ANCHOR.test(src))
      throw new Error('withAdsLocationOff: AppDelegate に広告の位置情報オフを書き込めませんでした');
    src = src.replace(ANCHOR, `$1    ${LINE}\n\n`);
    c.modResults.contents = src.replace('import React\n', `${IMPORT}\nimport React\n`);
    if (!c.modResults.contents.includes(IMPORT))
      throw new Error('withAdsLocationOff: GoogleMobileAds を import できませんでした');
    return c;
  });
