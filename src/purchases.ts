// 「広告を消す」の買い切り課金（App Store / Google Play）
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ErrorCode,
  endConnection,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  restorePurchases,
  type Purchase,
} from 'expo-iap';

/** 商品 ID は App Store と Google Play で同じ */
export const REMOVE_ADS_ID = 'com.shiraiatu.publictoiletmap.removeads';
const CACHE_KEY = 'adsRemoved';

const MESSAGES = {
  unavailable: 'いまは購入できません。インターネットにつながっているか確かめて、しばらくしてからもう一度試してください。',
  thanks: 'ありがとうございます。広告を消しました。',
  pending: '購入の承認待ちです。承認されると広告が消えます。',
  failed: '購入できませんでした。もう一度試してください。',
  restoreFailed: '購入の情報を取得できませんでした。ストアのアカウントにサインインしているか確かめてください。',
  restored: '購入を復元しました。広告は表示されません。',
  notFound: 'このアカウントでの購入は見つかりませんでした。',
};
const show = (key: keyof typeof MESSAGES) => Alert.alert('広告を消す', MESSAGES[key]);

const isOwned = (p: Purchase) =>
  p.productId === REMOVE_ADS_ID &&
  p.purchaseState === 'purchased' &&
  !('revocationDateIOS' in p && p.revocationDateIOS);

/** 購入済みの記録を読む（サインインの画面は出さない） */
async function checkOwned() {
  const owned = (await getAvailablePurchases({ onlyIncludeActiveItemsIOS: true })).filter(isOwned);
  // Android は3日以内に確認しないと返金されるので、済んでいないものを完了させる
  for (const p of owned)
    if ('isAcknowledgedAndroid' in p && p.isAcknowledgedAndroid === false)
      await finishTransaction({ purchase: p, isConsumable: false }).catch(() => {});
  return owned.length > 0;
}

export function usePurchases(enabled: boolean) {
  // null は確認前。購入済みの人に広告が一瞬出ないよう、前回の結果を読むまで広告を始めない
  const [adsRemoved, setAdsRemoved] = useState<boolean | null>(null);
  const [price, setPrice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 購入ボタンを押したか（起動時に届いた過去の購入でお礼を出さないため）
  const buying = useRef(false);
  // 購入が成立した回数（確認中に購入が済んだとき、古い結果で上書きしないため）
  const granted = useRef(0);

  const save = useCallback((value: boolean) => {
    setAdsRemoved(value);
    AsyncStorage.setItem(CACHE_KEY, value ? '1' : '0').catch(() => {});
  }, []);

  const finishBuying = useCallback((message?: keyof typeof MESSAGES) => {
    const byUser = buying.current;
    buying.current = false;
    if (!byUser) return;
    setBusy(false);
    if (message) show(message);
  }, []);

  /** ストアにつないで、価格と購入済みかどうかを読む */
  const refresh = useCallback(async () => {
    const before = granted.current;
    await initConnection();
    const [products, owned] = await Promise.all([
      fetchProducts({ skus: [REMOVE_ADS_ID], type: 'in-app' }).catch(() => null),
      checkOwned(),
    ]);
    const found = products?.find((p) => p.id === REMOVE_ADS_ID)?.displayPrice ?? null;
    if (found) setPrice(found);
    if (owned || granted.current === before) save(owned);
    return { owned, price: found };
  }, [save]);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(CACHE_KEY)
      .catch(() => null)
      .then((v) => alive && setAdsRemoved((now) => now ?? v === '1'));
    if (!enabled) return () => void (alive = false);

    // 購入の結果や、承認待ちだった購入（ファミリーの承認など）が済んだときに届く
    const updated = purchaseUpdatedListener(async (p) => {
      if (p.productId !== REMOVE_ADS_ID) return;
      if (p.purchaseState === 'pending') return finishBuying('pending');
      if (!isOwned(p)) return finishBuying();
      granted.current++;
      save(true);
      finishBuying('thanks');
      // 失敗しても、次の起動時にもう一度届く
      await finishTransaction({ purchase: p, isConsumable: false }).catch(() => {});
    });
    const failed = purchaseErrorListener((e) => {
      if (e.code === ErrorCode.UserCancelled) return finishBuying();
      if (e.code === ErrorCode.DeferredPayment || e.code === ErrorCode.Pending) return finishBuying('pending');
      if (e.code === ErrorCode.AlreadyOwned) {
        refresh().then(
          (r) => finishBuying(r.owned ? 'restored' : 'failed'),
          () => finishBuying('failed'),
        );
        return;
      }
      finishBuying('failed');
    });
    // つながらないときは、前回の結果のまま使う
    refresh().catch(() => {});
    return () => {
      alive = false;
      updated.remove();
      failed.remove();
      endConnection().catch(() => {});
    };
  }, [enabled, refresh, save, finishBuying]);

  const buy = async () => {
    if (busy) return;
    setBusy(true);
    buying.current = true;
    try {
      if (!price) {
        const r = await refresh();
        if (r.owned) return finishBuying('restored');
        if (!r.price) return finishBuying('unavailable');
      }
    } catch {
      return finishBuying('unavailable');
    }
    try {
      // 結果は上のリスナーに届く
      await requestPurchase({
        request: { apple: { sku: REMOVE_ADS_ID }, google: { skus: [REMOVE_ADS_ID] } },
        type: 'in-app',
      });
    } catch {
      // リスナーが先に知らせていれば何もしない（キャンセルのときに失敗と出さないため、少し待つ）
      setTimeout(() => finishBuying('failed'), 500);
    }
  };

  /** 機種変更やアプリの入れ直しのあと、購入済みの状態を取り戻す */
  const restore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await initConnection();
      // App Store と同期する（Apple アカウントのパスワードを聞かれることがある）
      await restorePurchases();
      const owned = await checkOwned();
      save(owned);
      show(owned ? 'restored' : 'notFound');
    } catch {
      show('restoreFailed');
    } finally {
      setBusy(false);
    }
  };

  return { adsRemoved, price, busy, buy, restore };
}
