# 全国トイレマップ（iOS / Android アプリ）

[Web版（public-toilet-map）](https://github.com/kumi0708/public-toilet-map) をスマホアプリにしたものです。Expo（React Native）で作っています。

地図は各OSの標準のものを使います。

- iOS: Appleマップ（APIキー不要）
- Android: Googleマップ（APIキーが必要）

## 主な機能

- 「いちばん近いトイレ」ボタン：1回タップすると現在地から最寄りのトイレを表示し、距離と徒歩の目安時間を出します
- 徒歩ルート：端末の地図アプリで開きます（iOSはAppleマップ、AndroidはGoogleマップ）
- 都道府県・市区町村、設備（バリアフリー／乳幼児設備／オストメイト）、出典で絞り込み
- 施設名・住所で検索
- 近い順・名前順の一覧
- 保存済み（端末内に保存）
- 地図上のピンはクラスタ表示
- データはアプリに内蔵しています。電波が弱い場所でも一覧を見られます
- 位置情報を許可しない場合は、地図の中心からの距離で表示します
- 画面の下にバナー広告（AdMob）。「広告を消す」を1回購入すると、ずっと表示されません

## 広告とアプリ内課金

- `admob.json`：AdMob のアプリ ID と広告ユニット ID。空のままのリリースビルドでは、広告も「広告を消す」も出ません
- `src/ads.tsx`：同意の確認、トラッキングの許可、バナー。開発ビルドでは Google のテスト広告を使います
- `src/purchases.ts`：買い切りの購入と復元（製品 ID は `com.shiraiatu.publictoiletmap.removeads`）
- `plugins/withAdsLocationOff.js`：広告 SDK が位置情報を自動で集めるのを止めます

公開前に必要な登録は [docs/app-store.md](docs/app-store.md) にまとめています。

## 収録データ

Web版と同じデータを `data/` に同梱しています。

- `data/osm.json`：全国のOpenStreetMap 31,593件（© OpenStreetMap contributors、ODbL 1.0）
- `data/data.json`：東京都内の追加データ 13,152件（CC BY 4.0）。出典は `data/sources.json` にあります

データを更新するときは、Web版の手順で再生成したファイルを `data/` にコピーしてください。

## 開発

Node.js 24、Xcode（iOS）、Android Studio（Android）を使います。

```bash
npm ci
```

### iOS

```bash
npx expo run:ios
```

CocoaPods が `Unicode Normalization not appropriate for ASCII-8BIT` で失敗するときは、`export LANG=en_US.UTF-8` を実行してから再実行してください。

### Android

Google Cloud で「Maps SDK for Android」を有効にし、APIキーを作ります。キーはリポジトリに書かず、環境変数で渡します。`app.config.js` が読み込みます。

```bash
GOOGLE_MAPS_API_KEY=取得したキー npx expo run:android
```

EAS Build を使う場合は、EAS の環境変数に `GOOGLE_MAPS_API_KEY` を登録します。

### 確認

```bash
npx tsc --noEmit
```

```bash
npx expo-doctor
```

`ios/` と `android/` は自動生成されるため、Gitでは管理しません。

## App Store への申請

申請に必要な設定は済んでいます。手順と App Store Connect に入力する文面は [docs/app-store.md](docs/app-store.md) にあります。

- プライバシーポリシー：[docs/privacy.html](docs/privacy.html)（公開して URL を登録します）
- スクリーンショット（6.9インチ）：`docs/screenshots/`
- アイコンと起動画面：`python3 scripts/make_icons.py` で作り直せます（Pillow が必要）
