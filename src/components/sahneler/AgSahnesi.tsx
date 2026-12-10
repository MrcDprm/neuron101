import type { SceneState, Value } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { doldur, kisaSayi, sayi } from '@/lib/bicim.ts';
import { dildeMi, dilYazisi } from '@/lib/sahne-dili.ts';

// Ağ tahtası: düğümler daire, bağlantılar çizgi. Pozitif ağırlık rota kırmızısı, negatif göl mavisi; çizginin
// kalınlığı ağırlığın büyüklüğüdür. Ağırlık değeri çizginin üstünde küçük bir kutuda yazar. Düğümün içinde o
// anki değeri, yanında adı durur. Düşen nöron, dropout'taki gibi, kesik çizgili soluk bir daire ve üstünde
// çarpıdır. Yerler sahne pikselindedir.
// Diziler ünitesi için üç parça daha: vektör, değeri renkle gösterilen küçük kareler şeridi; blok, ağın bir
// katmanını ya da bölümünü gösteren adlı kutu; ok, bloklar arasında akışın yönü. Karar kaydı 008, bölüm 3.
export const SAHNE = { genislik: 560, yukseklik: 336 } as const;
export const DUGUM_R = 24;
export const AGIRLIK_KUTU = { genislik: 52, yukseklik: 22 } as const;
// Ağırlık kutusu çizginin bu oranında durur: girdi tarafına yakın, böylece aynı düğüme gelen çizgilerin kutuları
// birbirinden ayrılır.
export const KUTU_ORANI = 0.42;

// İki düğüm arasındaki ağırlık kutusunun merkezi. Konular tutamacı buraya koyar. Çapraz giden iki çizginin kutuları
// ortada üst üste binmesin diye kenar kendi oranını verebilir.
export function kutuMerkezi(a: { x: number; y: number }, b: { x: number; y: number }, oran = KUTU_ORANI) {
  const boy = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [ux, uy] = [(b.x - a.x) / boy, (b.y - a.y) / boy];
  const [x1, y1, x2, y2] = [a.x + ux * DUGUM_R, a.y + uy * DUGUM_R, b.x - ux * DUGUM_R, b.y - uy * DUGUM_R];
  return { x: x1 + (x2 - x1) * oran, y: y1 + (y2 - y1) * oran };
}

const sayiOf = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const yaziOf = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

export interface Dugum {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly deger: number | null;
  readonly ad: string;
  readonly adYeri: 'ust' | 'alt' | 'sol' | 'sag';
  readonly vurgu: boolean;
  readonly renk: string;
  readonly opak: number;
  readonly dusuk: boolean;
  // kisa: 0,01'den küçük değerler 6e−5 gibi yazılır; kaybolan gradyan iki ondalıkta sıfır görünmesin diye.
  readonly kisa: boolean;
}

export interface Kenar {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly w: number;
  readonly yazi: string;
  readonly etkin: boolean;
  readonly opak: number;
  // Çizginin rengi: verilmezse ağırlığın işaretinden gelir. Kutu kapalıysa çizginin üstünde sayı yazmaz.
  readonly renk: string;
  readonly kutu: boolean;
  // Ağırlık kutusunun merkezi.
  readonly kx: number;
  readonly ky: number;
}

const RENKLER: Readonly<Record<string, string>> = { rota: RENK.rota, gol: RENK.gol, pirinc: RENK.pirinc, murekkep: RENK.murekkep, toprak: RENK.toprak[1] };

export const VEKTOR_HUCRE = 12;

export interface Vektor {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly v: readonly number[];
  readonly hucre: number;
  // Değer bu büyüklükte olunca renk tam doygun.
  readonly olcek: number;
  readonly dikey: boolean;
  readonly ad: string;
  readonly adYeri: 'sol' | 'ust' | 'alt';
  readonly vurgu: boolean;
  readonly opak: number;
}

export interface Blok {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly metin: string;
  readonly renk: string;
  readonly vurgu: boolean;
  readonly kesik: boolean;
  readonly opak: number;
}

export interface Ok {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly opak: number;
}

// Vektörün değer dizisi varlıkta virgülle ayrılmış yazıdır; çizelge yalnızca sayı ve yazı taşır.
export const vektorYazisi = (v: readonly number[]): string => v.map((x) => x.toFixed(4)).join(',');

export function agYerlesimi(frame: SceneState, etiketler: Readonly<Record<string, string>>, degerler: Readonly<Record<string, Value | undefined>>, dil: 'tr' | 'en') {
  const varliklar = Object.entries(frame).filter(([, e]) => dildeMi(e, dil));
  const metinOf = (anahtar: string) => (anahtar && etiketler[anahtar] ? doldur(etiketler[anahtar] ?? '', degerler, dil) : anahtar);
  // Ad ya da yazı: etiket anahtarı verilmişse o, yoksa varlığın kendi iki dilli metni.
  const adOf = (e: Readonly<Record<string, Value>>, alan: string) => {
    const anahtar = yaziOf(e[alan]);
    return anahtar ? metinOf(anahtar) : dilYazisi(e, dil);
  };
  const dugumler: Dugum[] = varliklar
    .filter(([id]) => id.startsWith('dugum-'))
    .map(([id, e]) => {
      const yer = yaziOf(e['yer']);
      return {
        id: id.slice('dugum-'.length),
        x: sayiOf(e['x']),
        y: sayiOf(e['y']),
        deger: typeof e['deger'] === 'number' ? e['deger'] : null,
        ad: adOf(e, 'ad'),
        adYeri: yer === 'alt' || yer === 'sol' || yer === 'sag' ? yer : 'ust',
        vurgu: sayiOf(e['vurgu']) >= 0.5,
        renk: RENKLER[yaziOf(e['renk'])] ?? RENK.levha,
        opak: sayiOf(e['opacity'], 1),
        dusuk: sayiOf(e['dusuk']) >= 0.5,
        kisa: yaziOf(e['bicim']) === 'kisa',
      };
    });
  const bul = (id: string) => dugumler.find((d) => d.id === id);
  const kenarlar: Kenar[] = varliklar
    .filter(([id]) => id.startsWith('kenar-'))
    .flatMap(([id, e]) => {
      const [a, b] = [bul(yaziOf(e['a'])), bul(yaziOf(e['b']))];
      if (!a || !b) return [];
      const boy = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const [ux, uy] = [(b.x - a.x) / boy, (b.y - a.y) / boy];
      // Çizgi düğümlerin kenarından başlayıp kenarında biter.
      const [x1, y1, x2, y2] = [a.x + ux * DUGUM_R, a.y + uy * DUGUM_R, b.x - ux * DUGUM_R, b.y - uy * DUGUM_R];
      const w = sayiOf(e['w']);
      const { x: kx, y: ky } = kutuMerkezi(a, b, sayiOf(e['oran'], KUTU_ORANI));
      const ozel = yaziOf(e['yazi']);
      const renk = RENKLER[yaziOf(e['renk'])] ?? (w >= 0 ? RENK.rota : RENK.gol);
      const kutu = sayiOf(e['kutu'], 1) >= 0.5;
      return [{ id: id.slice('kenar-'.length), x1, y1, x2, y2, w, yazi: ozel ? metinOf(ozel) : sayi(w, dil), etkin: sayiOf(e['etkin']) >= 0.5, opak: sayiOf(e['opacity'], 1), renk, kutu, kx, ky }];
    });
  const yazilar = varliklar
    .filter(([id]) => id.startsWith('yazi-'))
    .map(([id, e]) => ({ id, x: sayiOf(e['x']), y: sayiOf(e['y']), metin: adOf(e, 'etiket'), opak: sayiOf(e['opacity'], 1) }))
    .filter((y) => y.metin);
  const vektorler: Vektor[] = varliklar
    .filter(([id]) => id.startsWith('vektor-'))
    .map(([id, e]) => {
      const yer = yaziOf(e['yer']);
      return {
        id,
        x: sayiOf(e['x']),
        y: sayiOf(e['y']),
        v: yaziOf(e['v'])
          .split(',')
          .filter((s) => s !== '')
          .map(Number),
        hucre: sayiOf(e['hucre'], VEKTOR_HUCRE),
        olcek: sayiOf(e['olcek'], 1) || 1,
        dikey: yaziOf(e['yon']) === 'dikey',
        ad: adOf(e, 'ad'),
        adYeri: yer === 'ust' || yer === 'alt' ? yer : 'sol',
        vurgu: sayiOf(e['vurgu']) >= 0.5,
        opak: sayiOf(e['opacity'], 1),
      };
    });
  const bloklar: Blok[] = varliklar
    .filter(([id]) => id.startsWith('blok-'))
    .map(([id, e]) => ({
      id,
      x: sayiOf(e['x']),
      y: sayiOf(e['y']),
      w: sayiOf(e['w'], 80),
      h: sayiOf(e['h'], 32),
      metin: adOf(e, 'etiket'),
      renk: RENKLER[yaziOf(e['renk'])] ?? RENK.levha,
      vurgu: sayiOf(e['vurgu']) >= 0.5,
      kesik: sayiOf(e['kesik']) >= 0.5,
      opak: sayiOf(e['opacity'], 1),
    }));
  const oklar: Ok[] = varliklar
    .filter(([id]) => id.startsWith('ok-'))
    .map(([id, e]) => ({ id, x1: sayiOf(e['x1']), y1: sayiOf(e['y1']), x2: sayiOf(e['x2']), y2: sayiOf(e['y2']), opak: sayiOf(e['opacity'], 1) }));
  return { dugumler, kenarlar, yazilar, vektorler, bloklar, oklar };
}

// Serbest yazının kutusu: 15 piksellik italik yazı, karakter başına 0,6 em; çakışma testi de bunu kullanır.
export const yaziKutusu = (t: { x: number; y: number; metin: string }) => {
  const genislik = t.metin.length * 15 * 0.6;
  return { x: t.x - genislik / 2, y: t.y - 14, width: genislik, height: 18 };
};

// Düğüm adının kutusu: çakışma testi de bunu kullanır.
export function adKutusu(d: Dugum) {
  const genislik = d.ad.length * 15 * 0.6;
  const boy = 18;
  if (d.adYeri === 'alt') return { x: d.x - genislik / 2, y: d.y + DUGUM_R + 8, width: genislik, height: boy };
  if (d.adYeri === 'sol') return { x: d.x - DUGUM_R - 8 - genislik, y: d.y - boy / 2, width: genislik, height: boy };
  if (d.adYeri === 'sag') return { x: d.x + DUGUM_R + 8, y: d.y - boy / 2, width: genislik, height: boy };
  return { x: d.x - genislik / 2, y: d.y - DUGUM_R - 8 - boy, width: genislik, height: boy };
}

// Vektör şeridinin kutusu, adı dahil değil; adın kutusu ayrıdır. Ad 13 piksel italik, karakter başına 0,6 em.
export const vektorKutusu = (v: Vektor) => ({ x: v.x, y: v.y, width: v.dikey ? v.hucre : v.hucre * v.v.length, height: v.dikey ? v.hucre * v.v.length : v.hucre });
export function vektorAdKutusu(v: Vektor) {
  const k = vektorKutusu(v);
  const genislik = v.ad.length * 13 * 0.6;
  if (v.adYeri === 'ust') return { x: k.x + k.width / 2 - genislik / 2, y: k.y - 18, width: genislik, height: 15 };
  if (v.adYeri === 'alt') return { x: k.x + k.width / 2 - genislik / 2, y: k.y + k.height + 3, width: genislik, height: 15 };
  return { x: k.x - 6 - genislik, y: k.y + k.height / 2 - 8, width: genislik, height: 15 };
}

// Değerin rengi: artı rota kırmızısı, eksi göl mavisi; büyüklük ölçeğe oranla doygunluk olur.
const vektorDolgusu = (x: number, olcek: number) => ({ fill: x >= 0 ? RENK.rota : RENK.gol, fillOpacity: Math.min(1, Math.abs(x) / olcek) * 0.9 + 0.05 });

function okUcu(o: Ok) {
  const aci = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
  const uc = (d: number) => `${(o.x2 - 8 * Math.cos(aci + d)).toFixed(1)} ${(o.y2 - 8 * Math.sin(aci + d)).toFixed(1)}`;
  return `M${uc(0.45)} L${o.x2} ${o.y2} L${uc(-0.45)}`;
}

interface Props {
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  readonly degerler: Readonly<Record<string, Value | undefined>>;
  readonly dil: 'tr' | 'en';
}

export default function AgSahnesi({ frame, baslik, etiketler, degerler, dil }: Props) {
  const y = agYerlesimi(frame, etiketler, degerler, dil);
  return (
    <svg viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`} role="img" aria-label={baslik} className="ag-sahnesi">
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      {y.oklar.map((o) => (
        <g key={o.id} opacity={o.opak}>
          <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={RENK.murekkep} strokeWidth={1.6} />
          <path d={okUcu(o)} fill="none" stroke={RENK.murekkep} strokeWidth={1.6} />
        </g>
      ))}
      {y.bloklar.map((b) => (
        <g key={b.id} opacity={b.opak}>
          <rect
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx={6}
            fill={b.renk}
            fillOpacity={b.renk === RENK.levha ? 1 : 0.22}
            stroke={b.vurgu ? RENK.rota : RENK.murekkep}
            strokeWidth={b.vurgu ? 2.5 : 1.6}
            strokeDasharray={b.kesik ? '5 4' : undefined}
          />
          {b.metin && (
            <text x={b.x + b.w / 2} y={b.y + b.h / 2 + 5} textAnchor="middle" className="ag-blok">
              {b.metin}
            </text>
          )}
        </g>
      ))}
      {y.vektorler.map((v) => {
        const k = vektorKutusu(v);
        const a = vektorAdKutusu(v);
        return (
          <g key={v.id} opacity={v.opak}>
            {v.v.map((x, i) => (
              <rect key={i} x={v.dikey ? v.x : v.x + i * v.hucre} y={v.dikey ? v.y + i * v.hucre : v.y} width={v.hucre} height={v.hucre} {...vektorDolgusu(x, v.olcek)} />
            ))}
            <rect x={k.x} y={k.y} width={k.width} height={k.height} fill="none" stroke={v.vurgu ? RENK.rota : RENK.murekkep} strokeWidth={v.vurgu ? 2.2 : 1.2} />
            {v.ad && (
              <text x={v.adYeri === 'sol' ? a.x + a.width : a.x + a.width / 2} y={a.y + 12} textAnchor={v.adYeri === 'sol' ? 'end' : 'middle'} className="sahne-etiketi">
                {v.ad}
              </text>
            )}
          </g>
        );
      })}
      {y.kenarlar.map((k) => (
        <line
          key={k.id}
          x1={k.x1}
          y1={k.y1}
          x2={k.x2}
          y2={k.y2}
          stroke={k.renk}
          strokeWidth={1.2 + Math.min(4, Math.abs(k.w) * 1.4)}
          opacity={k.opak * (k.etkin ? 1 : 0.55)}
        />
      ))}
      {y.kenarlar.filter((k) => k.kutu).map((k) => (
        <g key={`w-${k.id}`} opacity={k.opak}>
          <rect
            x={k.kx - AGIRLIK_KUTU.genislik / 2}
            y={k.ky - AGIRLIK_KUTU.yukseklik / 2}
            width={AGIRLIK_KUTU.genislik}
            height={AGIRLIK_KUTU.yukseklik}
            rx={4}
            fill={RENK.levha}
            stroke={k.renk}
            strokeWidth={1.2}
          />
          <text x={k.kx} y={k.ky + 5} textAnchor="middle" className="ag-agirlik">
            {k.yazi}
          </text>
        </g>
      ))}
      {y.dugumler.map((d) => {
        const kutu = adKutusu(d);
        return (
          <g key={d.id} opacity={d.opak}>
            {d.vurgu && <circle cx={d.x} cy={d.y} r={DUGUM_R + 6} fill="none" stroke={RENK.rota} strokeWidth={2.5} />}
            <circle cx={d.x} cy={d.y} r={DUGUM_R} fill={d.renk} stroke={RENK.murekkep} strokeWidth={2} strokeDasharray={d.dusuk ? '5 4' : undefined} opacity={d.dusuk ? 0.45 : 1} />
            {d.dusuk && (
              <path
                d={`M${d.x - DUGUM_R * 0.7} ${d.y - DUGUM_R * 0.7} L${d.x + DUGUM_R * 0.7} ${d.y + DUGUM_R * 0.7} M${d.x + DUGUM_R * 0.7} ${d.y - DUGUM_R * 0.7} L${d.x - DUGUM_R * 0.7} ${d.y + DUGUM_R * 0.7}`}
                stroke={RENK.murekkep}
                strokeWidth={1.6}
                opacity={0.6}
              />
            )}
            {d.deger !== null && !d.dusuk && (
              <text x={d.x} y={d.y + 5} textAnchor="middle" className="ag-deger">
                {d.kisa ? kisaSayi(d.deger, dil) : sayi(d.deger, dil)}
              </text>
            )}
            {d.ad && (
              <text x={kutu.x + kutu.width / 2} y={kutu.y + 13} textAnchor="middle" className="duzlem-etiketi">
                {d.ad}
              </text>
            )}
          </g>
        );
      })}
      {y.yazilar.map((t) => (
        <text key={t.id} x={t.x} y={t.y} textAnchor="middle" className="duzlem-etiketi" opacity={t.opak}>
          {t.metin}
        </text>
      ))}
    </svg>
  );
}
