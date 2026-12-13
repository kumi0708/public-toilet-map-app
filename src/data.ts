// トイレデータの読み込みと整形（データはアプリに内蔵し、オフラインでも閲覧できる）
import osm from '../data/osm.json';
import tokyo from '../data/data.json';
import sourcesJson from '../data/sources.json';

export type Toilet = {
  id: string;
  pref: string;
  city: string;
  source: string;
  name: string;
  addr: string;
  // 座標がない施設は null（一覧にのみ表示）
  lat: number | null;
  lon: number | null;
  // [バリアフリー, 乳幼児設備, オストメイト]
  features: [boolean, boolean, boolean];
  query: string;
};

export const PREFS =
  '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(
    ' ',
  );

export const FEATURE_LABELS = ['バリアフリー', '乳幼児設備', 'オストメイト'] as const;
export const KINDS = ['OpenStreetMap', '自治体一覧', '公共施設等', '鉄道駅'] as const;

export const kindOf = (source: string) =>
  source === 'osm' ? 'OpenStreetMap' : source === '83' ? '公共施設等' : source === '84' ? '鉄道駅' : '自治体一覧';

// 検索用の正規化（全角半角・空白・大小文字の揺れを吸収）
export function norm(s: string) {
  let t = s;
  try {
    t = t.normalize('NFKC');
  } catch {
    // normalize 非対応環境ではそのまま使う
  }
  return t.replace(/\s/g, '').toLowerCase();
}

type OsmRow = [string, string, string, number, number, string, boolean, boolean, boolean, boolean];
type TokyoRow = {
  id: string;
  source: string;
  city: string;
  name: string;
  addr: string;
  features: boolean[];
  point?: [number, number] | null;
};

function build(): Toilet[] {
  const list: Toilet[] = [];
  for (const r of tokyo as TokyoRow[]) {
    const t: Toilet = {
      id: r.id,
      pref: '東京都',
      city: r.city,
      source: r.source,
      name: r.name,
      addr: r.addr,
      lat: r.point ? r.point[0] : null,
      lon: r.point ? r.point[1] : null,
      features: [!!r.features[0], !!r.features[1], !!r.features[2]],
      query: '',
    };
    t.query = norm(t.pref + t.city + t.name + t.addr);
    list.push(t);
  }
  for (const [id, pref, city, lat, lon, title, wheel, baby, ost, fee] of osm as OsmRow[]) {
    const name = (title || '公衆トイレ') + (fee ? '（有料）' : '');
    const t: Toilet = {
      id,
      pref,
      city,
      source: 'osm',
      name,
      addr: pref + city,
      lat,
      lon,
      features: [wheel, baby, ost],
      query: '',
    };
    t.query = norm(pref + city + name);
    list.push(t);
  }
  return list;
}

export const TOILETS = build();

// 都道府県ごとの市区町村一覧
export const CITIES: Record<string, string[]> = (() => {
  const m: Record<string, Set<string>> = {};
  for (const t of TOILETS) if (t.city) (m[t.pref] ??= new Set()).add(t.city);
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(m)) out[k] = [...v].sort((a, b) => a.localeCompare(b, 'ja'));
  return out;
})();

// 東京都の追加データの出典（自治体名, データセットID）
export const SOURCES = Object.entries(sourcesJson as Record<string, string[]>).map(([id, [city, slug]]) => ({
  id,
  label: city + ' ' + kindOf(id),
  url: 'https://catalog.data.metro.tokyo.lg.jp/dataset/' + slug,
}));
