import type { SceneState, Value } from '@root101/cekirdek';
import { useRef, type PointerEvent } from 'react';
import { RENK } from '@neuron101/cizim';
import { doldur, sabitSayi, sayi } from '@/lib/bicim.ts';
import { UI } from '@/i18n/ui.ts';
import { useIzgaraKlavyesi } from './izgaraKlavyesi.ts';

// Piksel tahtası: rakam çizilen ızgara, gizli katmanın küçük ızgarası, bir nöronun ağırlık haritası ve on
// olasılık çubuğu. Izgaralar üç biçimde boyanır: ikili, dolu hücre mürekkep; gri, değer kadar koyu; ısı, artı
// değer rota kırmızısı, eksi göl mavisi. Dokunulabilen ızgaraya kalemle dokunup sürükleyerek çizilir.
// Görüntü işleme konuları için ayrıca: veri adresli görüntü, büyüteç, histogram ve aktarım eğrisi.
export const SAHNE = { genislik: 560, yukseklik: 336 } as const;
export const YAZI_BOYU = 15;

const sayiOf = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const yaziOf = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

export interface Izgara {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly h: number;
  readonly n: number;
  readonly m: number;
  readonly v: readonly number[];
  // sinif: hücre değeri sınıf numarasıdır; 0 kağıt, 1 rota kırmızısı, 2 göl mavisi.
  readonly mod: 'ikili' | 'gri' | 'isi' | 'sinif';
  // Verilirse hücreye dokununca boyanan parçanın adı bu önek ve hücrenin sırasıdır, örneğin p17.
  readonly dokun: string;
  readonly vurgu: number;
  readonly opak: number;
  // Hücrelere yazılan sayılar, büyüteçte olduğu gibi; boş bırakılan hücreye yazı yazılmaz. Ondalık sayılar nokta
  // ile verilir ve dile göre yazılır, Türkçede virgülle; verilen kadar ondalık basamakla, 1.1 hücrede 1,1 olur.
  readonly sayi: readonly string[];
}

export interface ResimVarligi {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly src: string;
  readonly opak: number;
}

export interface Histogram {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly v: readonly number[];
  readonly cizgi: readonly number[];
  // Karşılaştırma için ikinci eğri, kesikli ve göl mavisi: ör. veri artırmasız ağın doğruluğu.
  readonly cizgi2: readonly number[];
  readonly esik: number;
}

// Mimari şeridindeki bir katmanın tensörü: türüne göre dolgulu bir blok. Genişlik kanal sayısını, yükseklik
// haritanın boyunu gösterir; ölçeği konu seçer.
export type TensorTuru = 'girdi' | 'conv' | 'pool' | 'fc' | 'artik';
export interface TensorBlogu {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly tur: TensorTuru;
  readonly vurgu: boolean;
}
const TENSOR_TURLERI: readonly TensorTuru[] = ['girdi', 'conv', 'pool', 'fc', 'artik'];

// Hücre yazısı: noktalı sayı verilen ondalık basamak sayısıyla dile göre yazılır; sayı olmayan yazı olduğu gibi,
// yalnızca eksi işareti düzeltilerek.
function hucreYazisi(t: string, dil: 'tr' | 'en'): string {
  const m = /^-?\d+(?:\.(\d+))?$/.exec(t);
  if (!m) return t.replace('-', '−');
  return m[1] ? sabitSayi(Number(t), m[1].length, dil) : sayi(Number(t), dil);
}

// Kutu türleri: gerçek kutu mürekkep, tahmin rota kırmızısı, öneri pirinç ve kesikli, elenen soluk ve kesikli. Tür
// verilmeyen eski kutu pirinç ve kesiklidir. Etiket kutunun üstüne küçük yazıyla yazılır.
export type KutuTuru = 'gercek' | 'tahmin' | 'oneri' | 'elenen' | 'eski';
const KUTU_TURLERI: readonly KutuTuru[] = ['gercek', 'tahmin', 'oneri', 'elenen'];
export interface KutuVarligi {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly tur: KutuTuru;
  readonly etiket: string;
}
export const KUTU_YAZI_BOYU = 11;
// Kutu etiketinin kapladığı yer: kutunun sol üst köşesinin hemen üstünde.
export const kutuEtiketKutusu = (k: KutuVarligi) => ({ x: k.x, y: k.y - KUTU_YAZI_BOYU - 2, width: k.etiket.length * KUTU_YAZI_BOYU * 0.62 + 2, height: KUTU_YAZI_BOYU + 2 });

const kutuStili = (tur: KutuTuru) =>
  tur === 'gercek'
    ? { stroke: RENK.murekkep, strokeWidth: 2 }
    : tur === 'tahmin'
      ? { stroke: RENK.rota, strokeWidth: 2.5 }
      : tur === 'oneri'
        ? { stroke: RENK.pirinc, strokeWidth: 1.6, strokeDasharray: '4 3' }
        : tur === 'elenen'
          ? { stroke: RENK.murekkep, strokeWidth: 1.4, strokeOpacity: 0.3, strokeDasharray: '3 3' }
          : { stroke: RENK.pirinc, strokeWidth: 2.5, strokeDasharray: '6 4' };

// HOG çiçeği: hücre başına dokuz çizgi. Çizgi yönü o yöndeki gradyana diktir, yani kenarın kendisi; uzunluğu
// histogram değeri. v hücre satırı, hücre sütunu, yön sırasıyla 0-1 arası.
export interface HogCicegi {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly h: number;
  readonly n: number;
  readonly m: number;
  readonly v: readonly number[];
  readonly vurgu: number;
}

// İz: bir nesnenin kareler boyunca merkezleri, Kalman'ın tahmin noktası ve belirsizlik elipsi. Yerler sahne pikselidir.
export interface IzVarligi {
  readonly id: string;
  readonly noktalar: readonly (readonly [number, number])[];
  readonly tahmin: readonly [number, number] | null;
  readonly rx: number;
  readonly ry: number;
  readonly aci: number;
  readonly renk: number;
}
const IZ_RENKLERI = [RENK.rota, RENK.gol, RENK.pirinc, RENK.toprak[5]] as const;

export interface Aktarim {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly v: readonly number[];
}

export interface Cubuk {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly uzunluk: number;
  readonly deger: number;
  readonly etiket: string;
  readonly vurgu: boolean;
}

export interface Yazi {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly metin: string;
}

export const CUBUK_BOYU = 14;
// Çubuğun solundaki rakam ve sağındaki yüzde için ayrılan yer.
export const CUBUK_ETIKET = 16;
export const CUBUK_DEGER = 34;

// Yazının kapladığı kutu: 15 piksellik yazıda karakter başına yaklaşık 0,62 em, ortalanmış.
export const yaziKutusu = (y: Yazi) => {
  const genislik = y.metin.length * YAZI_BOYU * 0.62;
  return { x: y.x - genislik / 2, y: y.y - YAZI_BOYU, width: genislik, height: YAZI_BOYU * 1.3 };
};

export function pikselYerlesimi(frame: SceneState, etiketler: Readonly<Record<string, string>>, degerler: Readonly<Record<string, Value | undefined>>, dil: 'tr' | 'en') {
  const varliklar = Object.entries(frame);
  const sayilar = (v: Value | undefined) => yaziOf(v).split(',').filter(Boolean).map(Number);
  const izgaralar: Izgara[] = varliklar
    .filter(([id]) => id.startsWith('izgara-'))
    .map(([id, e]) => {
      const n = Math.max(1, Math.round(sayiOf(e['n'], 12)));
      const mod = yaziOf(e['mod']);
      return {
        id,
        x: sayiOf(e['x']),
        y: sayiOf(e['y']),
        h: sayiOf(e['h'], 10),
        n,
        m: Math.max(1, Math.round(sayiOf(e['m'], n))),
        v: yaziOf(e['v']).split(',').filter(Boolean).map(Number),
        mod: mod === 'gri' || mod === 'isi' || mod === 'sinif' ? mod : 'ikili',
        dokun: yaziOf(e['dokun']),
        vurgu: Math.round(sayiOf(e['vurgu'], -1)),
        opak: sayiOf(e['opacity'], 1),
        sayi: yaziOf(e['sayi']) ? yaziOf(e['sayi']).split(',') : [],
      };
    });
  const cubuklar: Cubuk[] = varliklar
    .filter(([id]) => id.startsWith('cubuk-'))
    .map(([id, e]) => ({
      id,
      x: sayiOf(e['x']),
      y: sayiOf(e['y']),
      uzunluk: sayiOf(e['uzunluk'], 80),
      deger: Math.min(1, Math.max(0, sayiOf(e['deger']))),
      etiket: yaziOf(e['etiket']),
      vurgu: sayiOf(e['vurgu']) >= 0.5,
    }));
  const kutular: KutuVarligi[] = varliklar
    .filter(([id]) => id.startsWith('kutu-'))
    .map(([id, e]) => {
      const tur = yaziOf(e['tur']) as KutuTuru;
      const anahtar = yaziOf(e['etiket']);
      return {
        id,
        x: sayiOf(e['x']),
        y: sayiOf(e['y']),
        w: sayiOf(e['w']),
        h: sayiOf(e['h']),
        tur: KUTU_TURLERI.includes(tur) ? tur : 'eski',
        // Etiket bir metin anahtarı değilse olduğu gibi yazılır; boşlukla ayrılmış her sayı dile göre, 0.93 Türkçede 0,93.
        etiket: anahtar && etiketler[anahtar] ? doldur(etiketler[anahtar] ?? '', degerler, dil) : anahtar.split(' ').map((t) => (t ? hucreYazisi(t, dil) : t)).join(' '),
      };
    });
  const kesisimler = varliklar
    .filter(([id]) => id.startsWith('kesisim-'))
    .map(([id, e]) => ({ id, x: sayiOf(e['x']), y: sayiOf(e['y']), w: sayiOf(e['w']), h: sayiOf(e['h']) }));
  const hoglar: HogCicegi[] = varliklar
    .filter(([id]) => id.startsWith('hog-'))
    .map(([id, e]) => {
      const n = Math.max(1, Math.round(sayiOf(e['n'], 4)));
      return { id, x: sayiOf(e['x']), y: sayiOf(e['y']), h: sayiOf(e['h'], 20), n, m: Math.max(1, Math.round(sayiOf(e['m'], n))), v: sayilar(e['v']), vurgu: Math.round(sayiOf(e['vurgu'], -1)) };
    });
  const nokta = (s: string): [number, number] | null => {
    const [a, b] = s.split(',').map(Number);
    return a === undefined || b === undefined || Number.isNaN(a) || Number.isNaN(b) ? null : [a, b];
  };
  const izler: IzVarligi[] = varliklar
    .filter(([id]) => id.startsWith('iz-'))
    .map(([id, e]) => ({
      id,
      noktalar: yaziOf(e['noktalar'])
        .split(';')
        .map(nokta)
        .filter((p): p is [number, number] => p !== null),
      tahmin: nokta(yaziOf(e['tahmin'])),
      rx: sayiOf(e['rx']),
      ry: sayiOf(e['ry']),
      aci: sayiOf(e['aci']),
      renk: Math.round(sayiOf(e['renk'])) % IZ_RENKLERI.length,
    }));
  const yazilar: Yazi[] = varliklar
    .filter(([id]) => id.startsWith('yazi-'))
    .map(([id, e]) => {
      const anahtar = yaziOf(e['etiket']);
      return { id, x: sayiOf(e['x']), y: sayiOf(e['y']), metin: anahtar && etiketler[anahtar] ? doldur(etiketler[anahtar] ?? '', degerler, dil) : anahtar };
    })
    .filter((y) => y.metin);
  const resimler: ResimVarligi[] = varliklar
    .filter(([id]) => id.startsWith('resim-'))
    .map(([id, e]) => ({ id, x: sayiOf(e['x']), y: sayiOf(e['y']), w: sayiOf(e['w']), h: sayiOf(e['h']), src: yaziOf(e['src']), opak: sayiOf(e['opacity'], 1) }))
    .filter((r) => r.src);
  const histogramlar: Histogram[] = varliklar
    .filter(([id]) => id.startsWith('histogram-'))
    .map(([id, e]) => ({
      id,
      x: sayiOf(e['x']),
      y: sayiOf(e['y']),
      w: sayiOf(e['w']),
      h: sayiOf(e['h']),
      v: sayilar(e['v']),
      cizgi: sayilar(e['cizgi']),
      cizgi2: sayilar(e['cizgi2']),
      esik: sayiOf(e['esik'], -1),
    }));
  const tensorler: TensorBlogu[] = varliklar
    .filter(([id]) => id.startsWith('tensor-'))
    .map(([id, e]) => {
      const tur = yaziOf(e['tur']) as TensorTuru;
      return {
        id,
        x: sayiOf(e['x']),
        y: sayiOf(e['y']),
        w: sayiOf(e['w']),
        h: sayiOf(e['h']),
        tur: TENSOR_TURLERI.includes(tur) ? tur : 'conv',
        vurgu: sayiOf(e['vurgu']) >= 0.5,
      };
    });
  const a = frame['aktarim'];
  const aktarim: Aktarim | null = a ? { x: sayiOf(a['x']), y: sayiOf(a['y']), w: sayiOf(a['w']), h: sayiOf(a['h']), v: sayilar(a['v']) } : null;
  const b = frame['buyutec'];
  const buyutec = b ? { x: sayiOf(b['x']), y: sayiOf(b['y']), s: sayiOf(b['s']), ax: sayiOf(b['ax']), ay: sayiOf(b['ay']), as: sayiOf(b['as']) } : null;
  return { izgaralar, cubuklar, kutular, kesisimler, hoglar, izler, yazilar, resimler, histogramlar, tensorler, aktarim, buyutec };
}

// 0-1 arası değerleri kutunun içinde soldan sağa çizgi olarak çizer.
const egri = (v: readonly number[], x: number, y: number, w: number, h: number) =>
  v.map((d, i) => `${i ? 'L' : 'M'}${(x + ((i + 0.5) * w) / v.length).toFixed(1)} ${(y + h - Math.min(1, Math.max(0, d)) * h).toFixed(1)}`).join('');

interface Props {
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  readonly degerler: Readonly<Record<string, Value | undefined>>;
  readonly dil: 'tr' | 'en';
  readonly kalem?: string | null;
  readonly onBoya?: ((id: string) => void) | undefined;
}

function hucreRengi(z: Izgara, v: number): { fill: string; opacity: number } {
  if (z.mod === 'ikili') return { fill: v >= 0.5 ? RENK.murekkep : RENK.levha, opacity: 1 };
  if (z.mod === 'gri') return { fill: RENK.murekkep, opacity: Math.min(1, Math.max(0, v)) };
  if (z.mod === 'sinif') return { fill: v === 1 ? RENK.rota : v === 2 ? RENK.gol : RENK.levha, opacity: 1 };
  return { fill: v >= 0 ? RENK.rota : RENK.gol, opacity: Math.min(1, Math.abs(v)) };
}

// Katman türlerinin rengi: evrişim rota kırmızısı, pooling göl mavisi, tam bağlı pirinç, artık blok koyu toprak.
const TENSOR_RENGI: Readonly<Record<TensorTuru, string>> = { girdi: RENK.murekkep, conv: RENK.rota, pool: RENK.gol, fc: RENK.pirinc, artik: RENK.toprak[5] };

export default function PikselSahnesi({ frame, baslik, etiketler, degerler, dil, kalem = null, onBoya }: Props) {
  const y = pikselYerlesimi(frame, etiketler, degerler, dil);
  // Bir çizgi boyunca en son boyanan hücre: ızgara ve hücre sırası. Aynı hücre art arda boyanmaz.
  const son = useRef<{ z: string; r: number; c: number } | null>(null);
  const dokunulur = y.izgaralar.filter((z) => z.dokun);
  // Klavyeyle ilk dokunulabilen ızgarada çizilir; konularda dokunulabilen ızgara tektir.
  const klavyeIzgarasi = kalem && onBoya ? dokunulur[0] : undefined;
  const klavye = useIzgaraKlavyesi(klavyeIzgarasi?.m ?? 0, klavyeIzgarasi?.n ?? 0, (r, c) => {
    if (klavyeIzgarasi) onBoya?.(`${klavyeIzgarasi.dokun}${r * klavyeIzgarasi.n + c}`);
  });
  // İmlecin hücresi ekran okuyucuya duyurulur: yeri ve boyalı olup olmadığı.
  const ui = UI[dil];
  const imlecDegeri = klavyeIzgarasi?.v[klavye.imlec[0] * klavyeIzgarasi.n + klavye.imlec[1]] ?? 0;
  const duyuru = klavyeIzgarasi && klavye.gorunur
    ? `${doldur(ui.labirent.hucre, { r: klavye.imlec[0] + 1, c: klavye.imlec[1] + 1 }, dil)}, ${imlecDegeri >= 0.5 ? ui.boyali : ui.bos}`
    : '';

  function hucre(e: PointerEvent<SVGSVGElement>) {
    const m = e.currentTarget.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    for (const z of dokunulur) {
      const [c, r] = [Math.floor((p.x - z.x) / z.h), Math.floor((p.y - z.y) / z.h)];
      if (r >= 0 && r < z.m && c >= 0 && c < z.n) return { z, r, c };
    }
    return null;
  }

  // Hızlı sürüklemede iki olay arasında birkaç hücre geçilebilir: aradaki hücreler de sırayla boyanır.
  function boya(e: PointerEvent<SVGSVGElement>) {
    const h = hucre(e);
    if (!h || !onBoya) return;
    const once = son.current && son.current.z === h.z.id ? son.current : null;
    if (once && once.r === h.r && once.c === h.c) return;
    const [r0, c0] = once ? [once.r, once.c] : [h.r, h.c];
    const adim = Math.max(Math.abs(h.r - r0), Math.abs(h.c - c0));
    for (let k = once ? 1 : 0; k <= adim; k++) {
      const t = adim === 0 ? 1 : k / adim;
      onBoya(`${h.z.dokun}${Math.round(r0 + (h.r - r0) * t) * h.z.n + Math.round(c0 + (h.c - c0) * t)}`);
    }
    son.current = { z: h.z.id, r: h.r, c: h.c };
  }

  function bas(e: PointerEvent<SVGSVGElement>) {
    if (!kalem || !onBoya || e.button !== 0 || !hucre(e)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    son.current = null;
    boya(e);
  }

  function birak(e: PointerEvent<SVGSVGElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    son.current = null;
  }

  return (
    <svg
      viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`}
      role={klavyeIzgarasi ? 'application' : 'img'}
      aria-label={klavyeIzgarasi ? `${baslik}. ${ui.izgaraCiz}` : baslik}
      {...(klavyeIzgarasi ? klavye.svg : {})}
      className={kalem && dokunulur.length > 0 ? 'piksel-sahnesi boyanir' : 'piksel-sahnesi'}
      onPointerDown={bas}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) boya(e);
      }}
      onPointerUp={birak}
      onPointerCancel={birak}
    >
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      {y.resimler.map((r) => (
        <g key={r.id} opacity={r.opak}>
          <image href={r.src} x={r.x} y={r.y} width={r.w} height={r.h} preserveAspectRatio="none" className="piksel-resmi" />
          <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={RENK.murekkep} strokeWidth={1.5} />
        </g>
      ))}
      {y.histogramlar.map((h) => {
        const g = h.w / Math.max(1, h.v.length);
        return (
          <g key={h.id}>
            <path d={h.v.map((d, i) => (d > 0 ? `M${(h.x + i * g).toFixed(2)} ${h.y + h.h}v${(-d * h.h).toFixed(2)}h${g.toFixed(2)}v${(d * h.h).toFixed(2)}z` : '')).join('')} fill={RENK.soluk} />
            {h.cizgi2.length > 0 && <path d={egri(h.cizgi2, h.x, h.y, h.w, h.h)} fill="none" stroke={RENK.gol} strokeWidth={2} strokeDasharray="5 4" />}
            {h.cizgi.length > 0 && <path d={egri(h.cizgi, h.x, h.y, h.w, h.h)} fill="none" stroke={RENK.rota} strokeWidth={2} />}
            {h.esik >= 0 && <line x1={h.x + (h.esik + 0.5) * g} y1={h.y - 4} x2={h.x + (h.esik + 0.5) * g} y2={h.y + h.h} stroke={RENK.pirinc} strokeWidth={2.5} />}
            <line x1={h.x} y1={h.y + h.h} x2={h.x + h.w} y2={h.y + h.h} stroke={RENK.murekkep} strokeWidth={1.5} />
          </g>
        );
      })}
      {y.tensorler.map((t) => (
        <rect
          key={t.id}
          x={t.x}
          y={t.y}
          width={t.w}
          height={t.h}
          fill={TENSOR_RENGI[t.tur]}
          fillOpacity={t.tur === 'girdi' ? 0.15 : 0.85}
          stroke={t.vurgu ? RENK.pirinc : RENK.murekkep}
          strokeWidth={t.vurgu ? 3 : 1.2}
        />
      ))}
      {y.aktarim && (
        <g>
          <rect x={y.aktarim.x} y={y.aktarim.y} width={y.aktarim.w} height={y.aktarim.h} fill="none" stroke={RENK.murekkep} strokeWidth={1.5} />
          <line x1={y.aktarim.x} y1={y.aktarim.y + y.aktarim.h} x2={y.aktarim.x + y.aktarim.w} y2={y.aktarim.y} stroke={RENK.murekkep} strokeOpacity={0.3} strokeDasharray="4 4" />
          <path d={egri(y.aktarim.v.map((d) => d / 255), y.aktarim.x, y.aktarim.y, y.aktarim.w, y.aktarim.h)} fill="none" stroke={RENK.rota} strokeWidth={2.5} />
        </g>
      )}
      {y.izgaralar.map((z) => (
        <g key={z.id} opacity={z.opak}>
          {z.v.map((v, i) => {
            const [r, c] = [Math.floor(i / z.n), i % z.n];
            if (r >= z.m) return null;
            const renk = hucreRengi(z, v);
            return <rect key={i} x={z.x + c * z.h} y={z.y + r * z.h} width={z.h} height={z.h} fill={renk.fill} fillOpacity={renk.opacity} />;
          })}
          {/* Hücre çizgileri: yalnızca dokunulabilen ızgarada, çizmeyi kolaylaştırmak için. */}
          {z.dokun &&
            Array.from({ length: z.n - 1 }, (_, k) => (
              <line key={`d${k}`} x1={z.x + (k + 1) * z.h} y1={z.y} x2={z.x + (k + 1) * z.h} y2={z.y + z.m * z.h} stroke={RENK.murekkep} strokeOpacity={0.12} />
            ))}
          {z.dokun &&
            Array.from({ length: z.m - 1 }, (_, k) => (
              <line key={`y${k}`} x1={z.x} y1={z.y + (k + 1) * z.h} x2={z.x + z.n * z.h} y2={z.y + (k + 1) * z.h} stroke={RENK.murekkep} strokeOpacity={0.12} />
            ))}
          {z.sayi.map((t, i) =>
            t && i < z.n * z.m ? (
              <text
                key={`s${i}`}
                x={z.x + (i % z.n) * z.h + z.h / 2}
                y={z.y + Math.floor(i / z.n) * z.h + z.h / 2 + 3.5}
                textAnchor="middle"
                className="piksel-sayisi"
                fill={Math.abs(z.v[i] ?? 0) > 0.55 ? RENK.levha : RENK.murekkep}
              >
                {hucreYazisi(t, dil)}
              </text>
            ) : null,
          )}
          <rect x={z.x} y={z.y} width={z.n * z.h} height={z.m * z.h} fill="none" stroke={RENK.murekkep} strokeWidth={1.5} />
          {z.vurgu >= 0 && z.vurgu < z.n * z.m && (
            <rect
              x={z.x + (z.vurgu % z.n) * z.h - 1.5}
              y={z.y + Math.floor(z.vurgu / z.n) * z.h - 1.5}
              width={z.h + 3}
              height={z.h + 3}
              fill="none"
              stroke={RENK.pirinc}
              strokeWidth={3}
            />
          )}
        </g>
      ))}
      {y.buyutec && (
        <g fill="none" stroke={RENK.pirinc} strokeWidth={2}>
          <line x1={y.buyutec.x + y.buyutec.s} y1={y.buyutec.y} x2={y.buyutec.ax} y2={y.buyutec.ay} strokeOpacity={0.6} />
          <line x1={y.buyutec.x + y.buyutec.s} y1={y.buyutec.y + y.buyutec.s} x2={y.buyutec.ax} y2={y.buyutec.ay + y.buyutec.as} strokeOpacity={0.6} />
          <rect x={y.buyutec.x} y={y.buyutec.y} width={y.buyutec.s} height={y.buyutec.s} strokeWidth={2.5} />
          <rect x={y.buyutec.ax} y={y.buyutec.ay} width={y.buyutec.as} height={y.buyutec.as} />
        </g>
      )}
      {y.hoglar.map((g) => (
        <g key={g.id}>
          <rect x={g.x} y={g.y} width={g.n * g.h} height={g.m * g.h} fill={RENK.levha} stroke={RENK.murekkep} strokeWidth={1.5} />
          <path
            d={Array.from({ length: g.n * g.m }, (_, c) => {
              const [cx, cy] = [g.x + ((c % g.n) + 0.5) * g.h, g.y + (Math.floor(c / g.n) + 0.5) * g.h];
              return Array.from({ length: 9 }, (_, k) => {
                const d = g.v[c * 9 + k] ?? 0;
                if (d <= 0) return '';
                // Gradyan açısı (k + 0,5) × 20 derece; kenar ona diktir. Ekranda y aşağı doğru büyür.
                const a = (((k + 0.5) * 20 + 90) * Math.PI) / 180;
                const [dx, dy] = [(Math.cos(a) * d * g.h) / 2.2, (Math.sin(a) * d * g.h) / 2.2];
                return `M${(cx - dx).toFixed(1)} ${(cy - dy).toFixed(1)}L${(cx + dx).toFixed(1)} ${(cy + dy).toFixed(1)}`;
              }).join('');
            }).join('')}
            stroke={RENK.rota}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          {Array.from({ length: g.n - 1 }, (_, k) => (
            <line key={`d${k}`} x1={g.x + (k + 1) * g.h} y1={g.y} x2={g.x + (k + 1) * g.h} y2={g.y + g.m * g.h} stroke={RENK.murekkep} strokeOpacity={0.15} />
          ))}
          {Array.from({ length: g.m - 1 }, (_, k) => (
            <line key={`y${k}`} x1={g.x} y1={g.y + (k + 1) * g.h} x2={g.x + g.n * g.h} y2={g.y + (k + 1) * g.h} stroke={RENK.murekkep} strokeOpacity={0.15} />
          ))}
          {g.vurgu >= 0 && g.vurgu < g.n * g.m && (
            <rect x={g.x + (g.vurgu % g.n) * g.h} y={g.y + Math.floor(g.vurgu / g.n) * g.h} width={g.h} height={g.h} fill="none" stroke={RENK.pirinc} strokeWidth={3} />
          )}
        </g>
      ))}
      {y.kesisimler.map((k) => (
        <rect key={k.id} x={k.x} y={k.y} width={k.w} height={k.h} fill={RENK.rota} fillOpacity={0.35} />
      ))}
      {y.kutular.map((k) => (
        <rect key={k.id} x={k.x} y={k.y} width={k.w} height={k.h} fill="none" {...kutuStili(k.tur)} />
      ))}
      {/* Etiketler bütün kutulardan sonra ve zemin renkli bir dolgunun üstünde çizilir; komşu kutunun çizgisi
          altından geçse de yazı okunur. */}
      {y.kutular
        .filter((k) => k.etiket)
        .map((k) => {
          const e = kutuEtiketKutusu(k);
          return (
            <g key={`${k.id}-etiket`}>
              <rect x={e.x} y={e.y} width={e.width} height={e.height} fill={RENK.levha} fillOpacity={0.85} />
              <text x={k.x + 1} y={k.y - 3} className="kutu-etiketi" fill={kutuStili(k.tur).stroke} fillOpacity={k.tur === 'elenen' ? 0.5 : 1}>
                {k.etiket}
              </text>
            </g>
          );
        })}
      {y.izler.map((z) => {
        const renk = IZ_RENKLERI[z.renk];
        return (
          <g key={z.id} stroke={renk} fill="none">
            {z.tahmin && z.rx > 0 && (
              <ellipse cx={z.tahmin[0]} cy={z.tahmin[1]} rx={z.rx} ry={Math.max(0.5, z.ry)} transform={`rotate(${z.aci} ${z.tahmin[0]} ${z.tahmin[1]})`} strokeWidth={1.5} strokeDasharray="4 3" />
            )}
            {z.noktalar.length > 1 && <polyline points={z.noktalar.map((p) => p.join(',')).join(' ')} strokeWidth={2} strokeOpacity={0.8} />}
            {z.noktalar.map((p, i) => (
              <circle key={i} cx={p[0]} cy={p[1]} r={i === z.noktalar.length - 1 ? 3.5 : 2} fill={renk} stroke="none" />
            ))}
            {z.tahmin && <circle cx={z.tahmin[0]} cy={z.tahmin[1]} r={4} strokeWidth={2} fill={RENK.levha} fillOpacity={0.6} />}
          </g>
        );
      })}
      {y.cubuklar.map((c) => (
        <g key={c.id}>
          <text x={c.x + CUBUK_ETIKET / 2} y={c.y + CUBUK_BOYU - 2} textAnchor="middle" className="ag-agirlik">
            {c.etiket}
          </text>
          <rect x={c.x + CUBUK_ETIKET} y={c.y} width={c.uzunluk} height={CUBUK_BOYU} fill="none" stroke={RENK.murekkep} strokeOpacity={0.25} />
          <rect x={c.x + CUBUK_ETIKET} y={c.y} width={c.uzunluk * c.deger} height={CUBUK_BOYU} fill={c.vurgu ? RENK.rota : RENK.gol} />
          <text x={c.x + CUBUK_ETIKET + c.uzunluk + 4} y={c.y + CUBUK_BOYU - 2} className="ag-agirlik">
            {sayi(Math.round(c.deger * 100), dil)}
          </text>
        </g>
      ))}
      {y.yazilar.map((t) => (
        <text key={t.id} x={t.x} y={t.y} textAnchor="middle" className="duzlem-etiketi">
          {t.metin}
        </text>
      ))}
      {klavyeIzgarasi && klavye.gorunur && (
        <rect
          x={klavyeIzgarasi.x + klavye.imlec[1] * klavyeIzgarasi.h - 1.5}
          y={klavyeIzgarasi.y + klavye.imlec[0] * klavyeIzgarasi.h - 1.5}
          width={klavyeIzgarasi.h + 3}
          height={klavyeIzgarasi.h + 3}
          fill="none"
          stroke={RENK.pirinc}
          strokeWidth={2.5}
          className="klavye-imleci"
        />
      )}
      {/* Görünmeyen duyuru: sahnenin dışında, ekran okuyucu imlecin hücresini buradan okur. */}
      {klavyeIzgarasi && (
        <text x={-1000} y={-1000} aria-live="polite">
          {duyuru}
        </text>
      )}
    </svg>
  );
}
