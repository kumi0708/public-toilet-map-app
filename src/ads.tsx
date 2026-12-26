// 広告（AdMob）。画面の下のバナーだけを出す。急いで使うアプリなので全画面広告は出さない
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import mobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  BannerAd,
  BannerAdSize,
  MaxAdContentRating,
  TestIds,
} from 'react-native-google-mobile-ads';
import { getTrackingPermissionsAsync, requestTrackingPermissionsAsync } from 'expo-tracking-transparency';
import admob from '../admob.json';

// 開発中に本番の広告を出すと AdMob の規約違反になるので、リリースビルド以外ではテスト用を使う。
// EXPO_PUBLIC_ADS_TEST=1 を付けると、リリースビルドでもテスト用になる（動作確認用）
const useTestAds = __DEV__ || process.env.EXPO_PUBLIC_ADS_TEST === '1';
const ids = Platform.OS === 'ios' ? admob.ios : admob.android;
const bannerUnitId = useTestAds ? TestIds.ADAPTIVE_BANNER : ids.banner;

/** 広告の ID が設定されているか。未設定のリリースビルドでは、広告も「広告を消す」も出さない */
export const ADS_ENABLED = useTestAds || (!!ids.appId && !!ids.banner);

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type AdsState = { ready: boolean; privacyOptions: boolean };
let starting: Promise<AdsState> | null = null;

// 同意の確認（EU など必要な地域だけ表示）→ トラッキングの許可（iOS のみ）→ 広告 SDK の開始
async function start(): Promise<AdsState> {
  // 通信できないときは、前回までの同意の状態で判断する
  await AdsConsent.gatherConsent().catch(() => {});
  const consent = await AdsConsent.getConsentInfo();
  const privacyOptions =
    consent.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
  if (!consent.canRequestAds) return { ready: false, privacyOptions };

  if (Platform.OS === 'ios' && (await getTrackingPermissionsAsync()).status === 'undetermined') {
    // 起動直後は表示されないことがあるため、少し待つ
    await wait(1000);
    await requestTrackingPermissionsAsync();
  }
  await mobileAds().setRequestConfiguration({ maxAdContentRating: MaxAdContentRating.G });
  await mobileAds().initialize();
  return { ready: true, privacyOptions };
}

/** show が true になったら広告を準備する（購入済みなら何も聞かず、何も読み込まない） */
export function useAds(show: boolean): AdsState {
  const [state, setState] = useState<AdsState>({ ready: false, privacyOptions: false });
  useEffect(() => {
    if (!show || !ADS_ENABLED) return;
    let alive = true;
    starting ??= start();
    starting.then(
      (r) => alive && setState(r),
      // 失敗したら広告なしで動かし、次の機会にやり直す
      () => (starting = null),
    );
    return () => {
      alive = false;
    };
  }, [show]);
  return state;
}

/** 広告の同意をあとから変える画面（EU などで必要） */
export const showAdPrivacyOptions = () => AdsConsent.showPrivacyOptionsForm().catch(() => {});

/** 画面の下のバナー。読み込めるまでは高さ0で、読み込めたら場所を取る */
export function BannerBar({ bottomInset, onVisible }: { bottomInset: number; onVisible: (v: boolean) => void }) {
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onVisible(loaded);
    return () => onVisible(false);
  }, [loaded, onVisible]);

  // 電波が悪いなどで読み込めなかったら、1分後にもう一度試す
  useEffect(() => {
    if (!failed) return;
    const t = setTimeout(() => {
      setFailed(false);
      setAttempt((n) => n + 1);
    }, 60000);
    return () => clearTimeout(t);
  }, [failed]);

  return (
    <View style={loaded ? [st.bar, { paddingBottom: bottomInset }] : st.hidden}>
      <BannerAd
        key={attempt}
        unitId={bannerUnitId}
        // 画面の横幅いっぱいに広がるサイズ。非推奨だが、後継の LARGE は高さが増えて地図が狭くなるので使わない
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        onAdLoaded={() => setLoaded(true)}
        onAdFailedToLoad={() => {
          setLoaded(false);
          setFailed(true);
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  bar: { alignItems: 'center', paddingTop: 6, backgroundColor: 'white' },
  hidden: { height: 0, overflow: 'hidden' },
});
