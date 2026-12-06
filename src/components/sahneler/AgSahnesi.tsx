import type { SceneState, Value } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { doldur, kisaSayi, sayi } from '@/lib/bicim.ts';

// Ağ tahtası: düğümler daire, bağlantılar çizgi. Pozitif ağırlık rota kırmızısı, negatif göl mavisi; çizginin
// kalınlığı ağırlığın büyüklüğüdür. Ağırlık değeri çizginin üstünde küçük bir kutuda yazar. Düğümün içinde o
// anki değeri, yanında adı durur. Düşen nöron, dropout'taki gibi, kesik çizgili soluk bir daire ve üstünde
// çarpıdır. Yerler sahne pikselindedir.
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

export function agYerlesimi(frame: SceneState, etiketler: Readonly<Record<string, string>>, degerler: Readonly<Record<string, Value | undefined>>, dil: 'tr' | 'en') {
  const varliklar = Object.entries(frame);
  const metinOf = (anahtar: string) => (anahtar && etiketler[anahtar] ? doldur(etiketler[anahtar] ?? '', degerler, dil) : anahtar);
  const dugumler: Dugum[] = varliklar
    .filter(([id]) => id.startsWith('dugum-'))
    .map(([id, e]) => {
      const yer = yaziOf(e['yer']);
      return {
        id: id.slice('dugum-'.length),
        x: sayiOf(e['x']),
        y: sayiOf(e['y']),
        deger: typeof e['deger'] === 'number' ? e['deger'] : null,
        ad: metinOf(yaziOf(e['ad'])),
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
    .map(([id, e]) => ({ id, x: sayiOf(e['x']), y: sayiOf(e['y']), metin: metinOf(yaziOf(e['etiket'])), opak: sayiOf(e['opacity'], 1) }))
    .filter((y) => y.metin);
  return { dugumler, kenarlar, yazilar };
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
