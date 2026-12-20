# App Review への返信（Guideline 2.1 - Information Needed）

App Store Connect の「App Reviewに返信」に下の英文を貼り、実機で撮った画面収録（プロジェクト直下の `review-recording.mp4`。現在地が映るため Git には入れていません）を添付します。
同じ英文を「App Reviewに関する情報」の「メモ」にも貼ります。

---

Hello, thank you for reviewing our app. Here is the requested information.

1. Screen recording
Attached is a screen recording captured on a physical iPhone 17 Pro Max running iOS 27.2.1 (recorded through iPhone Mirroring on a Mac). It starts from launching the app and shows the typical flow: the nationwide map, tapping "いちばん近いトイレ" (nearest toilet) and allowing location access, viewing the details, saving it, opening walking directions in Apple Maps and returning to the app, filtering by the wheelchair-accessible feature and by prefecture, the list view, searching, and the data sources screen.
The app has no account registration or login, no user-generated content, and no paid content.

2. Purpose and target audience
全国トイレマップ (Nationwide Toilet Map) helps people in Japan quickly find the nearest public toilet. It is for anyone who is out and about: commuters, travelers, parents with small children, elderly people, and wheelchair users. With one tap it shows the nearest public toilet, its distance and walking time, and whether it has wheelchair access, a baby changing table, or ostomate facilities. All data is bundled in the app, so the list works even with a weak network connection.

3. How to use the main features
No login, setup, or sample files are required.
- Launch the app: a map of Japan with clustered toilet locations appears.
- Tap "いちばん近いトイレ" at the bottom and allow location access: the map zooms to the nearest toilet and shows its details.
- Tap "徒歩ルートを開く" to open walking directions in Apple Maps.
- Use the chips at the top to filter by prefecture, city, or features (wheelchair, baby changing table, ostomate), and the search field to search by name or address.
- Tap the "一覧" (list) button at the bottom to see toilets sorted by distance or name.
- Tap the bookmark icon on the details card to save a toilet; saved toilets are stored only on the device.
If location access is denied, distances are measured from the center of the map.

4. External services and data
- Apple Maps (MapKit) for map display and walking directions.
- Toilet data bundled in the app from open data: OpenStreetMap (© OpenStreetMap contributors, ODbL) and public toilet open data published by Tokyo municipalities (CC BY 4.0). Prefecture and city names are assigned using the Ministry of Land, Infrastructure, Transport and Tourism's National Land Numerical Information (administrative boundaries). Sources are listed in the app's information screen (the "i" button).
- No servers, analytics, advertising, authentication, payment, or AI services are used. No personal data is collected or sent off the device.

5. Regional differences
The app is distributed only in Japan and contains data for public toilets in Japan. It works the same everywhere; there are no regional differences in features.

6. Regulated industry / third-party material
Not applicable. The app is not in a regulated industry. The bundled data is open data used under the ODbL and CC BY 4.0 licenses with attribution shown in the app.

7. In-App Purchase
None. The app is free with no in-app purchases.

---

# App Review への返信（2回目：起動後のクラッシュ／Guideline 2.1）

ビルド 1.0.0 (2) を選んで再提出するときに「App Reviewに返信」へ貼る英文です。

---

Hello, thank you for reporting the crash.

We reproduced and fixed it. When the device's location was far outside Japan (for example, in the United States), tapping "いちばん近いトイレ" (nearest toilet) tried to show both the current location and the nearest toilet in Japan on the map. The resulting map region was larger than MapKit allows, so MapKit raised an exception and the app quit.

In build 1.0.0 (2):
- Every map movement is now clamped to a valid region before it is passed to MapKit.
- When the nearest toilet is more than 50 km away, the app shows only the area around that toilet.

We reproduced the crash with a release build in the iOS Simulator with the location set to Cupertino, CA, and confirmed that the fixed build no longer crashes there on both iPhone and iPad. The nearest-toilet flow in Tokyo, Japan, works as before.

Please note that the app's toilet data covers Japan only, so outside Japan the nearest toilet will be in Japan.

Thank you.
