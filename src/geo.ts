// 距離計算と地図まわりのユーティリティ
import { Linking, Platform } from 'react-native';
import type { Region } from 'react-native-maps';

export type LatLng = { latitude: number; longitude: number };

// 2点間の距離（m）
export function distance(a: LatLng, lat: number, lon: number) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (lat - a.latitude) * rad;
  const dLon = (lon - a.longitude) * rad;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function formatDistance(m: number) {
  if (!isFinite(m)) return '座標なし';
  return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km';
}

// 徒歩の目安（分速80m）
export function walkMinutes(m: number) {
  return Math.max(1, Math.round(m / 80));
}

// Region から Supercluster 用のズームレベルを求める
export function zoomOf(region: Region) {
  return Math.max(0, Math.min(20, Math.round(Math.log2(360 / region.longitudeDelta))));
}

export function bboxOf(region: Region, pad = 0.12): [number, number, number, number] {
  const w = region.longitudeDelta * (0.5 + pad);
  const h = region.latitudeDelta * (0.5 + pad);
  return [region.longitude - w, region.latitude - h, region.longitude + w, region.latitude + h];
}

// 端末標準の地図アプリで徒歩ルートを開く（iOS: Appleマップ / Android: Googleマップ）
export async function openWalkingRoute(lat: number, lon: number, label: string) {
  const dest = `${lat},${lon}`;
  if (Platform.OS === 'ios') {
    await Linking.openURL(`maps://?daddr=${dest}&dirflg=w&q=${encodeURIComponent(label)}`).catch(() =>
      Linking.openURL(`https://maps.apple.com/?daddr=${dest}&dirflg=w`),
    );
    return;
  }
  // Googleマップアプリがなければブラウザ版へ（canOpenURL は Android 11 以降 queries 宣言が必要なため使わない）
  await Linking.openURL(`google.navigation:q=${dest}&mode=w`).catch(() =>
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${dest}`),
  );
}
