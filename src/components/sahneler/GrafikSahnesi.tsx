import type { SceneState, Value } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { doldur, kisaSayi, sabitSayi, sayi } from '@/lib/bicim.ts';

// Grafik tahtası: çubuklar, üstüne oturan bir eğri, üstte bir ölçek çubuğu ya da dilimli bir rulet şeridi.
// Eksenler adım adım yeniden ölçeklenir; çubuklar ve eğri bu ölçeğe göre akarak yer değiştirir.
export const SAHNE = { genislik: 560, yukseklik: 320 } as const;
export const ALAN = { x: 52, y: 64, genislik: 484, yukseklik: 208 } as const;
export const OLCEK_BANDI = { x: 52, y: 14, genislik: 484, yukseklik: 34 } as const;
export const ETIKET_BOYU = 13;
// Rulet şeridi ölçek bandının yerinde durur: her bireyin dilimi seçilme olasılığı kadar geniştir, ibre üstünden gösterir.
export const SERIT = { x: 52, y: 22, genislik: 484, yukseklik: 22 } as const;
export const IBRE_BOYU = 9;
// Dilim bu genişlikten darsa içine harf yazılmaz; harf dilimin kenarlarına taşmasın.
export const DILIM_YAZISI = 14;
// Çubuğun üstündeki sayı, örneğin seçilme olasılığı, çubuğun tepesinin bu kadar üstüne yazılır.
export const UST_YAZI_PAYI = 6;

const sayiOf = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const vurguRengi = (v: number): string => (v >= 1 ? RENK.rota : v >= 0.5 ? RENK.pirinc : RENK.toprak[2]);
const yaziOf = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

// Çentik aralığı: çubuk sayısı arttıkça çentik yazıları seyrekleşir, birbirine binmez.
export const centikAraligi = (aralik: number): number => (aralik > 24 ? 5 : aralik > 12 ? 2 : 1);

export function grafikYerlesimi(frame: SceneState) {
  const g = frame['grafik'];
  const xMin = sayiOf(g?.['xMin']);
  const xMax = sayiOf(g?.['xMax'], 1);
  const yMax = Math.max(1e-9, sayiOf(g?.['yMax'], 1));
  const px = (x: number) => ALAN.x + ((x - xMin + 0.5) / (xMax - xMin + 1)) * ALAN.genislik;
  const py = (y: number) => ALAN.y + ALAN.yukseklik - (Math.min(y, yMax) / yMax) * ALAN.yukseklik;
  const birim = ALAN.genislik / (xMax - xMin + 1);
  const cubuklar = Object.entries(frame)
    .filter(([id]) => id.startsWith('cubuk-'))
    .map(([id, e]) => {
      const x = sayiOf(e['x']);
      const h = sayiOf(e['h']);
      // vurgu: 1 seçilen birey, 0,5 turnuvaya giren aday; ust: çubuğun tepesine yazılan sayı. bicim 'kisa' iken
      // sayı kısa yazılır: katmanların sapması gibi 3e−8 ile 3520 arasında gezen sayılar için.
      const ust = e['ust'];
      return {
        id,
        x: px(x) - birim * 0.4,
        genislik: birim * 0.8,
        y: py(h),
        yukseklik: ALAN.y + ALAN.yukseklik - py(h),
        deger: x,
        etiket: yaziOf(e['etiket']),
        vurgu: sayiOf(e['vurgu']),
        ust: typeof ust === 'number' ? ust : null,
        kisa: yaziOf(e['bicim']) === 'kisa',
        opak: sayiOf(e['opacity'], 1),
      };
    });
  // Çentikler: çubukların tam sayı değerleri, aralığa göre seyreltilerek.
  const adim = centikAraligi(Math.round(xMax - xMin + 1));
  const centikler: { x: number; deger: number }[] = [];
  const etiketliCubuk = cubuklar.some((c) => c.etiket);
  if (!etiketliCubuk) {
    for (let v = Math.ceil(xMin); v <= Math.floor(xMax); v++) if ((v - Math.ceil(xMin)) % adim === 0) centikler.push({ x: px(v), deger: v });
  }
  const e = frame['egri'];
  let egri: string | null = null;
  if (e) {
    const mu = sayiOf(e['mu']);
    const sigma = Math.max(1e-6, sayiOf(e['sigma'], 1));
    const parcalar: string[] = [];
    for (let k = 0; k <= 120; k++) {
      const x = xMin - 0.5 + ((xMax - xMin + 1) * k) / 120;
      const yogunluk = Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI));
      parcalar.push(`${k ? 'L' : 'M'}${px(x).toFixed(1)} ${py(yogunluk).toFixed(1)}`);
    }
    egri = parcalar.join(' ');
  }
  const olcek = frame['olcek'];
  const olcekCubugu = olcek ? { oran: Math.min(1, Math.max(0, sayiOf(olcek['oran']))), etiket: yaziOf(olcek['etiket']), opak: sayiOf(olcek['opacity'], 1) } : null;
  // Rulet şeridinin dilimleri: bas ve son, şeridin 0 ile 1 arasındaki uçları.
  const dilimler = Object.entries(frame)
    .filter(([id]) => id.startsWith('dilim-'))
    .map(([id, d]) => {
      const bas = Math.min(1, Math.max(0, sayiOf(d['bas'])));
      const son = Math.min(1, Math.max(bas, sayiOf(d['son'])));
      return { id, x: SERIT.x + bas * SERIT.genislik, genislik: (son - bas) * SERIT.genislik, etiket: yaziOf(d['etiket']), vurgu: sayiOf(d['vurgu']), opak: sayiOf(d['opacity'], 1) };
    });
  const i = frame['ibre'];
  const ibre = i ? { x: SERIT.x + Math.min(1, Math.max(0, sayiOf(i['oran']))) * SERIT.genislik, opak: sayiOf(i['opacity'], 1) } : null;
  return { cubuklar, centikler, egri, egriOpak: sayiOf(e?.['opacity'], 1), olcek: olcekCubugu, dilimler, ibre, xEtiket: yaziOf(g?.['xEtiket']) };
}

// Çubuğun üstündeki sayının yazısı; çakışma testi de genişliği bundan ölçer.
export const ustYazisi = (c: { readonly ust: number | null; readonly kisa: boolean }, dil: 'tr' | 'en'): string =>
  c.ust === null ? '' : c.kisa ? kisaSayi(c.ust, dil, 2) : sabitSayi(c.ust, 2, dil);

interface Props {
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  readonly degerler: Readonly<Record<string, Value | undefined>>;
  readonly dil: 'tr' | 'en';
}

export default function GrafikSahnesi({ frame, baslik, etiketler, degerler, dil }: Props) {
  const y = grafikYerlesimi(frame);
  const tabanY = ALAN.y + ALAN.yukseklik;
  return (
    <svg viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`} role="img" aria-label={baslik} className="grafik-sahnesi">
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      {y.cubuklar.map((c) => (
        <g key={c.id} opacity={c.opak}>
          <rect x={c.x} y={c.y} width={c.genislik} height={Math.max(0, c.yukseklik)} fill={vurguRengi(c.vurgu)} stroke={RENK.murekkep} strokeWidth={1.2} />
          {c.ust !== null && (
            <text x={c.x + c.genislik / 2} y={c.y - UST_YAZI_PAYI} textAnchor="middle" className="grafik-centik">
              {ustYazisi(c, dil)}
            </text>
          )}
          {c.etiket && etiketler[c.etiket] && (
            <text x={c.x + c.genislik / 2} y={tabanY + 20} textAnchor="middle" className="sahne-etiketi">
              {etiketler[c.etiket]}
            </text>
          )}
        </g>
      ))}
      {y.egri && <path d={y.egri} fill="none" stroke={RENK.rota} strokeWidth={2.6} opacity={y.egriOpak} />}
      <line x1={ALAN.x} y1={tabanY} x2={ALAN.x + ALAN.genislik} y2={tabanY} stroke={RENK.murekkep} strokeWidth={1.6} />
      {y.centikler.map((c) => (
        <g key={c.deger}>
          <line x1={c.x} y1={tabanY} x2={c.x} y2={tabanY + 5} stroke={RENK.murekkep} strokeWidth={1.2} />
          <text x={c.x} y={tabanY + 19} textAnchor="middle" className="grafik-centik">
            {sayi(c.deger, dil)}
          </text>
        </g>
      ))}
      {y.xEtiket && etiketler[y.xEtiket] && (
        <text x={ALAN.x + ALAN.genislik} y={tabanY + 40} textAnchor="end" className="sahne-etiketi">
          {etiketler[y.xEtiket]}
        </text>
      )}
      {y.dilimler.map((d) => (
        <g key={d.id} opacity={d.opak}>
          <rect x={d.x} y={SERIT.y} width={d.genislik} height={SERIT.yukseklik} fill={vurguRengi(d.vurgu)} stroke={RENK.murekkep} strokeWidth={1.2} />
          {d.etiket && etiketler[d.etiket] && d.genislik >= DILIM_YAZISI && (
            <text x={d.x + d.genislik / 2} y={SERIT.y + 15} textAnchor="middle" className={d.vurgu >= 1 ? 'grafik-centik secili' : 'grafik-centik'}>
              {etiketler[d.etiket]}
            </text>
          )}
        </g>
      ))}
      {y.ibre && (
        <path
          d={`M${y.ibre.x.toFixed(1)} ${SERIT.y + 3} l${-IBRE_BOYU / 2} ${-IBRE_BOYU} h${IBRE_BOYU}Z`}
          fill={RENK.murekkep}
          opacity={y.ibre.opak}
        />
      )}
      {y.olcek && (
        <g opacity={y.olcek.opak}>
          <rect x={OLCEK_BANDI.x} y={OLCEK_BANDI.y + 18} width={OLCEK_BANDI.genislik} height={12} rx={3} fill={RENK.levha} stroke={RENK.murekkep} strokeWidth={1.2} />
          <rect x={OLCEK_BANDI.x} y={OLCEK_BANDI.y + 18} width={OLCEK_BANDI.genislik * y.olcek.oran} height={12} rx={3} fill={RENK.rota} />
          {y.olcek.etiket && etiketler[y.olcek.etiket] && (
            <text x={OLCEK_BANDI.x} y={OLCEK_BANDI.y + 12} className="duzlem-etiketi">
              {doldur(etiketler[y.olcek.etiket] ?? '', degerler, dil)}
            </text>
          )}
        </g>
      )}
    </svg>
  );
}
