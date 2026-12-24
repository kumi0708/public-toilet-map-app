// 全国トイレマップ（iOS: Appleマップ / Android: Googleマップ）
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ActivityIndicator,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import MapView, { Marker, type Region } from 'react-native-maps';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Supercluster from 'supercluster';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { CITIES, FEATURE_LABELS, KINDS, PREFS, SOURCES, TOILETS, kindOf, norm, type Toilet } from './src/data';
import {
  bboxOf,
  distance,
  formatDistance,
  openWalkingRoute,
  safeRegion,
  walkMinutes,
  zoomOf,
  type LatLng,
} from './src/geo';
import { ADS_ENABLED, BannerBar, showAdPrivacyOptions, useAds } from './src/ads';
import { usePurchases } from './src/purchases';

const BLUE = '#2563eb';
const INK = '#1f2937';
const SUB = '#6b7280';
const FEATURE_ICONS = ['wheelchair-accessibility', 'baby-carriage', 'medical-bag'] as const;
const JAPAN: Region = { latitude: 36.5, longitude: 137.2, latitudeDelta: 22, longitudeDelta: 22 };
const PAGE = 60;

// 地図の準備ができるまで起動画面を表示したままにする
SplashScreen.preventAutoHideAsync().catch(() => {});

type Picker = 'pref' | 'city' | 'kind' | null;
type Props = { cluster: boolean; cluster_id?: number; point_count?: number; t?: Toilet };

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);
  // 地図の移動は必ずここを通す（無効な範囲を渡すと MapKit が例外を出して落ちるため）
  const moveTo = useCallback((r: Region) => {
    const safe = safeRegion(r);
    if (safe) mapRef.current?.animateToRegion(safe);
  }, []);
  const [region, setRegion] = useState<Region>(JAPAN);
  const [userLoc, setUserLoc] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(false);
  const [text, setText] = useState('');
  const query = useDeferredValue(norm(text));
  const [pref, setPref] = useState('');
  const [city, setCity] = useState('');
  const [kind, setKind] = useState('');
  const [features, setFeatures] = useState([false, false, false]);
  const [onlySaved, setOnlySaved] = useState(false);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Toilet | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [byName, setByName] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [picker, setPicker] = useState<Picker>(null);
  const [about, setAbout] = useState(false);
  const [notice, setNotice] = useState('');
  const { adsRemoved, price, busy, buy, restore } = usePurchases(ADS_ENABLED);
  const ads = useAds(adsRemoved === false);
  const [bannerShown, setBannerShown] = useState(false);
  // バナーが出ている間は、ホームバーの余白をバナー側で取る
  const bottomInset = bannerShown ? 0 : insets.bottom;

  // 地図の準備完了が来なくても起動画面を閉じる
  useEffect(() => {
    const t = setTimeout(() => SplashScreen.hideAsync().catch(() => {}), 5000);
    return () => clearTimeout(t);
  }, []);

  // 保存済みの読み込み
  useEffect(() => {
    AsyncStorage.getItem('toilets').then((v) => v && setSaved(new Set(JSON.parse(v))));
  }, []);

  // 位置情報がすでに許可されていれば現在地を取得しておく
  useEffect(() => {
    Location.getForegroundPermissionsAsync().then(async ({ granted }) => {
      if (!granted) return;
      const p = await Location.getLastKnownPositionAsync();
      if (p) setUserLoc(p.coords);
    });
  }, []);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4500);
  }, []);

  // 絞り込み
  const rows = useMemo(
    () =>
      TOILETS.filter(
        (t) =>
          (!pref || t.pref === pref) &&
          (!city || t.city === city) &&
          (!kind || kindOf(t.source) === kind) &&
          (!onlySaved || saved.has(t.id)) &&
          features.every((on, i) => !on || t.features[i]) &&
          (!query || t.query.includes(query)),
      ),
    [pref, city, kind, onlySaved, saved, features, query],
  );

  // 地図上のクラスタ
  const index = useMemo(() => {
    const sc = new Supercluster<Props, Props>({ radius: 60, maxZoom: 17 });
    sc.load(
      rows
        .filter((t) => t.lat != null)
        .map((t) => ({
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: [t.lon!, t.lat!] },
          properties: { cluster: false, t },
        })),
    );
    return sc;
  }, [rows]);
  const clusters = useMemo(() => index.getClusters(bboxOf(region), zoomOf(region)), [index, region]);

  // 距離の基準：現在地があれば現在地、なければ地図の中心
  const base: LatLng = userLoc ?? region;
  const sorted = useMemo(() => {
    const withD = rows.map((t) => ({ t, d: t.lat != null ? distance(base, t.lat, t.lon!) : Infinity }));
    withD.sort(byName ? (a, b) => a.t.name.localeCompare(b.t.name, 'ja') : (a, b) => a.d - b.d);
    return withD;
  }, [rows, base.latitude, base.longitude, byName]);

  // 絞り込み結果が収まるように地図を動かす（座標のある施設がなければ false）
  const fitRows = () => {
    let [a, b, c, d] = [90, -90, 180, -180];
    let n = 0;
    for (const t of rows) {
      if (t.lat == null) continue;
      n++;
      a = Math.min(a, t.lat);
      b = Math.max(b, t.lat);
      c = Math.min(c, t.lon!);
      d = Math.max(d, t.lon!);
    }
    if (!n) return false;
    moveTo({
      latitude: (a + b) / 2,
      longitude: (c + d) / 2,
      latitudeDelta: Math.max(0.008, (b - a) * 1.6),
      longitudeDelta: Math.max(0.008, (d - c) * 1.3),
    });
    return true;
  };
  const fitAll = () => void fitRows();

  // 条件を変えたら該当範囲へ地図を合わせる
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    setLimit(PAGE);
    setSelected(null);
    if (!fitRows() && rows.length) setListOpen(true);
  }, [pref, city, kind, onlySaved, features, query]);

  const toggleSave = (t: Toilet) => {
    const next = new Set(saved);
    if (next.has(t.id)) next.delete(t.id);
    else next.add(t.id);
    setSaved(next);
    AsyncStorage.setItem('toilets', JSON.stringify([...next]));
  };

  const choose = (t: Toilet) => {
    setSelected(t);
    setListOpen(false);
    if (t.lat != null)
      moveTo({
        latitude: t.lat,
        longitude: t.lon!,
        latitudeDelta: Math.min(region.latitudeDelta, 0.006),
        longitudeDelta: Math.min(region.longitudeDelta, 0.006),
      });
  };

  // 現在地を取得（必要なら権限を求める）
  const getLocation = async (): Promise<LatLng | null> => {
    const { granted, canAskAgain } = await Location.requestForegroundPermissionsAsync();
    if (!granted) {
      if (!canAskAgain)
        Alert.alert('位置情報がオフです', '設定アプリで位置情報の利用を許可してください。', [
          { text: 'キャンセル', style: 'cancel' },
          { text: '設定を開く', onPress: () => Linking.openSettings() },
        ]);
      else flash('位置情報が許可されていないため、地図の中心からの距離で表示します。');
      return null;
    }
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setUserLoc(p.coords);
    return p.coords;
  };

  const locate = async () => {
    setLocating(true);
    try {
      const p = await getLocation();
      if (p)
        moveTo({ ...p, latitudeDelta: 0.012, longitudeDelta: 0.012 });
    } catch {
      flash('現在地を取得できませんでした。');
    } finally {
      setLocating(false);
    }
  };

  // いちばん近いトイレを1タップで表示
  const nearest = async () => {
    setLocating(true);
    try {
      const p = (await getLocation()) ?? region;
      let best: Toilet | null = null;
      let bestD = Infinity;
      for (const t of rows) {
        if (t.lat == null) continue;
        const d = distance(p, t.lat, t.lon!);
        if (d < bestD) [best, bestD] = [t, d];
      }
      if (!best) return flash('条件に合うトイレがありません。');
      setSelected(best);
      setListOpen(false);
      // 現在地が遠い（海外など）ときはトイレの周辺だけを表示する
      if (bestD > 50000) {
        moveTo({ latitude: best.lat!, longitude: best.lon!, latitudeDelta: 0.01, longitudeDelta: 0.01 });
        return;
      }
      // 現在地と最寄りトイレが両方入る範囲（近すぎるときも街区が見える程度に）
      const dLat = Math.max(0.004, Math.abs(p.latitude - best.lat!) * 2.6);
      const dLon = Math.max(0.004, Math.abs(p.longitude - best.lon!) * 2.2);
      moveTo({
        latitude: (p.latitude + best.lat!) / 2 - dLat * 0.12,
        longitude: (p.longitude + best.lon!) / 2,
        latitudeDelta: dLat,
        longitudeDelta: dLon,
      });
    } catch {
      flash('現在地を取得できませんでした。');
    } finally {
      setLocating(false);
    }
  };

  const selectedD = selected?.lat != null ? distance(base, selected.lat, selected.lon!) : Infinity;
  const pickerItems =
    picker === 'pref' ? ['', ...PREFS] : picker === 'city' ? ['', ...(CITIES[pref] ?? [])] : ['', ...KINDS];
  const pickerValue = picker === 'pref' ? pref : picker === 'city' ? city : kind;
  const pickerAll = picker === 'pref' ? '全国' : picker === 'city' ? 'すべての市区町村' : '全データ';

  return (
    <View style={s.root}>
      <StatusBar style="dark" />
      <View style={s.main}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={JAPAN}
        onMapReady={() => SplashScreen.hideAsync().catch(() => {})}
        onRegionChangeComplete={setRegion}
        showsUserLocation={!!userLoc}
        showsMyLocationButton={false}
        showsPointsOfInterests={false}
        toolbarEnabled={false}
        mapPadding={{ top: insets.top + 150, right: 0, bottom: 120, left: 0 }}
        onPress={(e) => {
          if (e.nativeEvent.action !== 'marker-press') setSelected(null);
        }}
      >
        {clusters.map((c) => {
          const [lon, lat] = c.geometry.coordinates;
          const p = c.properties as Props;
          if (p.cluster) {
            const n = p.point_count!;
            const size = n < 10 ? 34 : n < 100 ? 40 : n < 1000 ? 46 : 54;
            return (
              <Marker
                key={'c' + p.cluster_id}
                coordinate={{ latitude: lat, longitude: lon }}
                tracksViewChanges={false}
                onPress={() => {
                  const z = Math.min(index.getClusterExpansionZoom(p.cluster_id!), 18);
                  const delta = 360 / 2 ** z;
                  moveTo({ latitude: lat, longitude: lon, latitudeDelta: delta, longitudeDelta: delta });
                }}
              >
                <View style={[s.cluster, { width: size, height: size, borderRadius: size / 2 }]}>
                  <Text style={s.clusterText}>{n}</Text>
                </View>
              </Marker>
            );
          }
          const t = p.t!;
          // 選択中のピンは下で別に描く
          if (selected?.id === t.id) return null;
          return <Pin key={t.id} t={t} active={false} onPress={() => setSelected(t)} />;
        })}
        {selected?.lat != null && <Pin key={selected.id + '-on'} t={selected} active onPress={() => {}} />}
      </MapView>

      {/* 上部：検索と絞り込み */}
      <SafeAreaView edges={['top']} style={s.top} pointerEvents="box-none">
        <View style={s.card}>
          <View style={s.titleRow}>
            <Icon name="human-male-female" size={22} color={BLUE} />
            <Text style={s.title}>全国トイレマップ</Text>
            {ADS_ENABLED && adsRemoved === false && (
              <Pressable style={s.removeAds} onPress={() => setAbout(true)} hitSlop={8} accessibilityRole="button">
                <Text style={s.removeAdsText}>広告を消す</Text>
              </Pressable>
            )}
            <Pressable onPress={() => setAbout(true)} hitSlop={10} accessibilityLabel="出典・利用上の注意">
              <Icon name="information-outline" size={22} color={SUB} />
            </Pressable>
          </View>
          <View style={s.search}>
            <Icon name="magnify" size={20} color={SUB} />
            <TextInput
              style={s.input}
              value={text}
              onChangeText={setText}
              placeholder="施設名・住所で検索"
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            <Chip icon="map-marker" label={pref || '全国'} on={!!pref} caret onPress={() => setPicker('pref')} />
            {!!pref && <Chip label={city || '市区町村'} on={!!city} caret onPress={() => setPicker('city')} />}
            {FEATURE_LABELS.map((label, i) => (
              <Chip
                key={label}
                icon={FEATURE_ICONS[i]}
                label={label}
                on={features[i]}
                onPress={() => setFeatures(features.map((v, j) => (j === i ? !v : v)))}
              />
            ))}
            <Chip icon="bookmark" label="保存済み" on={onlySaved} onPress={() => setOnlySaved(!onlySaved)} />
            <Chip label={kind || '出典'} on={!!kind} caret onPress={() => setPicker('kind')} />
          </ScrollView>
        </View>
        {!!notice && (
          <View style={s.notice}>
            <Text style={s.noticeText}>{notice}</Text>
          </View>
        )}
      </SafeAreaView>

      {/* 右側の地図操作ボタン */}
      {!listOpen && (
        <View style={[s.fabs, { bottom: bottomInset + (selected ? 330 : 150) }]}>
          <Fab icon="fit-to-screen-outline" label="全体を表示" onPress={fitAll} />
          <Fab icon="crosshairs-gps" label="現在地" onPress={locate} />
        </View>
      )}

      {/* 下部：選択中の施設／いちばん近いトイレ／一覧 */}
      <View style={[s.bottom, { paddingBottom: bottomInset + 8 }]}>
        {selected && !listOpen ? (
          <View style={s.sheet}>
            <View style={s.detailHead}>
              <Text style={s.detailName} numberOfLines={2}>
                {selected.name}
              </Text>
              <Pressable onPress={() => setSelected(null)} hitSlop={10} accessibilityLabel="閉じる">
                <Icon name="close" size={22} color={SUB} />
              </Pressable>
            </View>
            <Text style={s.meta}>
              {isFinite(selectedD)
                ? `${userLoc ? '現在地' : '地図の中心'}から ${formatDistance(selectedD)}` +
                  (selectedD <= 50000 ? `・徒歩約${walkMinutes(selectedD)}分` : '')
                : '座標なし'}
            </Text>
            <Text style={s.meta}>
              {kindOf(selected.source)}・{selected.addr}
            </Text>
            <Tags t={selected} />
            <View style={s.actions}>
              {selected.lat != null && (
                <Pressable
                  style={[s.primary, { flex: 1 }]}
                  onPress={() => openWalkingRoute(selected.lat!, selected.lon!, selected.name)}
                >
                  <Icon name="walk" size={20} color="white" />
                  <Text style={s.primaryText}>徒歩ルートを開く</Text>
                </Pressable>
              )}
              <Pressable
                style={s.secondary}
                onPress={() => toggleSave(selected)}
                accessibilityLabel={saved.has(selected.id) ? '保存を解除' : '保存'}
              >
                <Icon name={saved.has(selected.id) ? 'bookmark' : 'bookmark-outline'} size={22} color={BLUE} />
              </Pressable>
            </View>
          </View>
        ) : !listOpen ? (
          <Pressable style={s.nearest} onPress={nearest} disabled={locating}>
            {locating ? <ActivityIndicator color="white" /> : <Icon name="navigation-variant" size={24} color="white" />}
            <Text style={s.nearestText}>いちばん近いトイレ</Text>
          </Pressable>
        ) : null}

        {listOpen && (
          <View style={[s.sheet, s.list]}>
            <FlatList
              data={sorted.slice(0, limit)}
              keyExtractor={(x) => x.t.id}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text style={s.empty}>該当するトイレがありません</Text>}
              onEndReached={() => limit < sorted.length && setLimit(limit + PAGE)}
              renderItem={({ item: { t, d } }) => (
                <Pressable style={s.row} onPress={() => choose(t)}>
                  <View style={{ flex: 1 }}>
                    <View style={s.rowHead}>
                      <Text style={s.rowName} numberOfLines={1}>
                        {t.name}
                      </Text>
                      <Text style={s.dist}>{formatDistance(d)}</Text>
                    </View>
                    <Text style={s.meta} numberOfLines={1}>
                      {kindOf(t.source)}・{t.addr}
                    </Text>
                    <Tags t={t} />
                  </View>
                  <Pressable onPress={() => toggleSave(t)} hitSlop={8} style={{ padding: 6 }}>
                    <Icon name={saved.has(t.id) ? 'bookmark' : 'bookmark-outline'} size={22} color={BLUE} />
                  </Pressable>
                </Pressable>
              )}
            />
          </View>
        )}

        <View style={s.bar}>
          <Pressable style={s.barMain} onPress={() => setListOpen(!listOpen)}>
            <Icon name={listOpen ? 'map' : 'format-list-bulleted'} size={20} color={INK} />
            <Text style={s.barText}>{listOpen ? '地図を見る' : `一覧 ${sorted.length.toLocaleString()}件`}</Text>
          </Pressable>
          {listOpen && (
            <Pressable onPress={() => setByName(!byName)} style={s.sort}>
              <Icon name="sort" size={18} color={SUB} />
              <Text style={s.sortText}>{byName ? '名前順' : userLoc ? '現在地から近い順' : '地図の中心から近い順'}</Text>
            </Pressable>
          )}
        </View>
      </View>

      </View>

      {ads.ready && adsRemoved === false && <BannerBar bottomInset={insets.bottom} onVisible={setBannerShown} />}

      {/* 都道府県・市区町村・出典の選択 */}
      <Modal visible={!!picker} animationType="slide" transparent onRequestClose={() => setPicker(null)}>
        <Pressable style={s.backdrop} onPress={() => setPicker(null)} />
        <View style={[s.modal, { paddingBottom: insets.bottom }]}>
          <FlatList
            data={pickerItems}
            keyExtractor={(x) => x || '_all'}
            renderItem={({ item }) => (
              <Pressable
                style={s.option}
                onPress={() => {
                  if (picker === 'pref') {
                    setPref(item);
                    setCity('');
                  } else if (picker === 'city') setCity(item);
                  else setKind(item);
                  setPicker(null);
                }}
              >
                <Text style={[s.optionText, item === pickerValue && { color: BLUE, fontWeight: '700' }]}>
                  {item || pickerAll}
                </Text>
                {item === pickerValue && <Icon name="check" size={20} color={BLUE} />}
              </Pressable>
            )}
          />
        </View>
      </Modal>

      {/* 出典・利用上の注意 */}
      <Modal visible={about} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAbout(false)}>
        <ScrollView contentContainerStyle={s.about}>
          <View style={s.detailHead}>
            <Text style={s.detailName}>出典・利用上の注意</Text>
            <Pressable onPress={() => setAbout(false)} hitSlop={10}>
              <Icon name="close" size={24} color={SUB} />
            </Pressable>
          </View>
          {ADS_ENABLED && (
            <View style={s.adBox}>
              <Text style={s.adTitle}>広告</Text>
              {adsRemoved ? (
                <Text style={s.adDone}>広告は表示されません（購入済み）</Text>
              ) : (
                <Pressable style={[s.primary, busy && s.disabled]} onPress={buy} disabled={busy} accessibilityRole="button">
                  {busy && <ActivityIndicator color="white" />}
                  <Text style={s.primaryText}>{price ? `広告を消す　${price}` : '広告を消す'}</Text>
                </Pressable>
              )}
              <Pressable onPress={restore} disabled={busy} hitSlop={6} accessibilityRole="button">
                <Text style={[s.adLink, busy && s.disabled]}>購入を復元</Text>
              </Pressable>
              <Text style={s.adNote}>
                1回の購入で、広告がずっと表示されなくなります。機種変更やアプリを入れ直したときは「購入を復元」を押してください。
              </Text>
              {ads.privacyOptions && !adsRemoved && (
                <Pressable onPress={showAdPrivacyOptions} hitSlop={6} accessibilityRole="button">
                  <Text style={s.adLink}>広告のプライバシー設定</Text>
                </Pressable>
              )}
            </View>
          )}
          <Text style={s.p}>
            全国の OpenStreetMap と東京都内の公開情報を加工して掲載しています。データはアプリに内蔵しているため、電波が弱い場所でも一覧を見られます。件数はデータのレコード数で、複数フロアや出典間で同じ施設が重複することがあります。座標がない施設は一覧にのみ掲載します。
          </Text>
          <Text style={s.p}>
            駅改札内、利用者専用、営業時間制限、有料の施設も含みます。設備の表示がない場合は未確認を含みます。利用可否や料金は現地でご確認ください。名称が未登録の場合は「公衆トイレ」と表示します。
          </Text>
          <Text style={s.p}>位置情報は距離の計算にのみ使い、外部へ送信しません（広告にも使いません）。地図は端末標準の地図（iOS: Appleマップ、Android: Googleマップ）を使用しています。</Text>
          <Text style={s.h}>全国データ</Text>
          <Link url="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors（ODbL 1.0）</Link>
          <Link url="https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2025.html">
            国土数値情報（行政区域データ、2025年、国土交通省）を加工して市区町村を判定
          </Link>
          <Text style={s.h}>東京都内の追加データ（CC BY 4.0）</Text>
          <Text style={s.p}>名称、住所、設備情報等を整形して掲載しています。東京都福祉局の公共施設等・鉄道駅は車椅子使用者対応トイレが対象です。</Text>
          <Link url="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Link>
          {SOURCES.map((x) => (
            <Link key={x.id} url={x.url}>
              {x.label}
            </Link>
          ))}
        </ScrollView>
      </Modal>
    </View>
  );
}

function Pin({ t, active, onPress }: { t: Toilet; active: boolean; onPress: () => void }) {
  return (
    <Marker
      coordinate={{ latitude: t.lat!, longitude: t.lon! }}
      anchor={{ x: 0.5, y: 1 }}
      tracksViewChanges={false}
      zIndex={active ? 10 : 1}
      onPress={onPress}
    >
      <View style={s.pinWrap}>
        <View style={[s.pin, active && s.pinActive]}>
          <Icon name="human-male-female" size={active ? 22 : 17} color="white" />
        </View>
        <View style={[s.pinTail, active && { borderTopColor: '#dc2626' }]} />
      </View>
    </Marker>
  );
}

function Chip(props: { label: string; on: boolean; onPress: () => void; icon?: string; caret?: boolean }) {
  return (
    <Pressable style={[s.chip, props.on && s.chipOn]} onPress={props.onPress}>
      {props.icon && <Icon name={props.icon as never} size={16} color={props.on ? 'white' : INK} />}
      <Text style={[s.chipText, props.on && { color: 'white' }]}>{props.label}</Text>
      {props.caret && <Icon name="chevron-down" size={16} color={props.on ? 'white' : SUB} />}
    </Pressable>
  );
}

function Fab(props: { icon: string; label: string; onPress: () => void }) {
  return (
    <Pressable style={s.fab} onPress={props.onPress} accessibilityLabel={props.label}>
      <Icon name={props.icon as never} size={24} color={INK} />
    </Pressable>
  );
}

function Tags({ t }: { t: Toilet }) {
  if (!t.features.some(Boolean)) return null;
  return (
    <View style={s.tags}>
      {FEATURE_LABELS.map((label, i) =>
        t.features[i] ? (
          <View key={label} style={s.tag}>
            <Icon name={FEATURE_ICONS[i]} size={13} color="#047857" />
            <Text style={s.tagText}>{label}</Text>
          </View>
        ) : null,
      )}
    </View>
  );
}

function Link({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <Text style={s.link} onPress={() => Linking.openURL(url)}>
      {children}
    </Text>
  );
}

const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.15,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 4,
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#eef2f7' },
  main: { flex: 1 },
  removeAds: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: '#eff6ff' },
  removeAdsText: { fontSize: 12, fontWeight: '700', color: BLUE },
  adBox: { marginTop: 10, padding: 14, gap: 10, borderRadius: 14, backgroundColor: '#f8fafc' },
  adTitle: { fontSize: 15, fontWeight: '800', color: INK },
  adDone: { fontSize: 14, fontWeight: '700', color: '#047857' },
  adLink: { fontSize: 14, fontWeight: '600', color: BLUE, textAlign: 'center' },
  adNote: { fontSize: 12, lineHeight: 18, color: SUB },
  disabled: { opacity: 0.5 },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  card: { margin: 10, marginBottom: 0, padding: 10, borderRadius: 16, backgroundColor: 'white', ...shadow },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  title: { flex: 1, fontSize: 17, fontWeight: '800', color: INK },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
  },
  input: { flex: 1, paddingVertical: 9, fontSize: 16, color: INK },
  chips: { gap: 6, paddingTop: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#d1d5db',
    backgroundColor: 'white',
  },
  chipOn: { backgroundColor: BLUE, borderColor: BLUE },
  chipText: { fontSize: 13, color: INK, fontWeight: '600' },
  notice: { margin: 10, padding: 10, borderRadius: 10, backgroundColor: 'rgba(31,41,55,0.9)' },
  noticeText: { color: 'white', fontSize: 13 },
  fabs: { position: 'absolute', right: 12, gap: 10 },
  fab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 10, gap: 8 },
  nearest: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 16,
    backgroundColor: BLUE,
    ...shadow,
  },
  nearestText: { color: 'white', fontSize: 18, fontWeight: '800' },
  sheet: { padding: 14, borderRadius: 16, backgroundColor: 'white', ...shadow },
  list: { height: 460, padding: 0, paddingHorizontal: 14 },
  detailHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 4 },
  detailName: { flex: 1, fontSize: 18, fontWeight: '800', color: INK },
  meta: { fontSize: 13, color: SUB, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: BLUE,
  },
  primaryText: { color: 'white', fontWeight: '700', fontSize: 15 },
  secondary: {
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#ecfdf5',
  },
  tagText: { fontSize: 11, color: '#047857' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    backgroundColor: 'white',
    ...shadow,
  },
  barMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14 },
  barText: { fontSize: 15, fontWeight: '700', color: INK },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14 },
  sortText: { fontSize: 13, color: SUB },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowName: { flex: 1, fontSize: 15, fontWeight: '700', color: INK },
  dist: { fontSize: 13, color: BLUE, fontWeight: '700' },
  empty: { padding: 24, textAlign: 'center', color: SUB },
  cluster: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(37,99,235,0.88)',
    borderWidth: 3,
    borderColor: 'white',
  },
  clusterText: { color: 'white', fontWeight: '800', fontSize: 13 },
  pinWrap: { alignItems: 'center' },
  pin: {
    padding: 6,
    borderRadius: 12,
    backgroundColor: BLUE,
    borderWidth: 2,
    borderColor: 'white',
  },
  pinActive: { backgroundColor: '#dc2626', padding: 8 },
  pinTail: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: BLUE,
    marginTop: -1,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
  modal: { maxHeight: '65%', backgroundColor: 'white', borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  optionText: { flex: 1, fontSize: 16, color: INK },
  about: { padding: 20, paddingBottom: 60 },
  h: { marginTop: 18, marginBottom: 4, fontSize: 15, fontWeight: '800', color: INK },
  p: { marginTop: 10, fontSize: 14, lineHeight: 21, color: INK },
  link: { marginTop: 6, fontSize: 14, color: BLUE },
});
