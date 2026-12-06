import type { SceneState, Value } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { sabitSayi, sayi } from '@/lib/bicim.ts';

// Matris tezgahı: sayı hücrelerinden matrisler, satır ve sütun vurguları, dolan sonuç hücreleri.
// Sahne masadaki sahne alanının oranındadır; telefonda da hücreler okunur boyda kalır, kamera gerekmez.
export const SAHNE = { genislik: 560, yukseklik: 320 } as const;
export const HUCRE = { genislik: 54, yukseklik: 44 } as const;
export const YAZI_BOYU = 18;

const sayiOf = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const yaziOf = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

// Bir matris varlığının hücre genişliği; hücre aletleri de sahneyle aynı genişliği kullanır.
export const hucreGenisligi = (e: Readonly<Record<string, Value>> | undefined): number => sayiOf(e?.['hucreGenislik'], HUCRE.genislik);

export interface Matris {
  readonly id: string;
  readonly ad: string;
  readonly satir: number;
  readonly sutun: number;
  readonly x: number;
  readonly y: number;
  readonly hucreler: readonly { readonly i: number; readonly j: number; readonly deger: number | null }[];
  readonly opak: number;
  // Hücredeki sayının ondalık basamağı; verilmezse tam sayılar ondalıksız, ötekiler iki ondalıkla yazılır.
  readonly basamak: number | null;
  // Hücrenin genişliği; verilmezse HUCRE.genislik. 54 piksellik hücreye üç karakter rahat sığar. −1,3 gibi dört
  // karakterli sayılar 64 piksel ister: dar hücrede yan yana iki sayı, 16,3 ile 29,8 gibi, tek sayı gibi okunur.
  readonly hucreGenislik: number;
}

export interface Kutu {
  readonly x: number;
  readonly y: number;
  readonly genislik: number;
  readonly yukseklik: number;
}

// Matrisin kapladığı alan: üstteki adı ve alttaki boyut yazısı dahil.
export const matrisKutusu = (m: Matris): Kutu => ({
  x: m.x - 8,
  y: m.y - 30,
  genislik: m.sutun * m.hucreGenislik + 16,
  yukseklik: m.satir * HUCRE.yukseklik + 56,
});

export function tezgahYerlesimi(frame: SceneState) {
  const matrisler: Matris[] = Object.entries(frame)
    .filter(([id]) => id.startsWith('matris-'))
    .map(([id, e]) => {
      const satir = sayiOf(e['satir']);
      const sutun = sayiOf(e['sutun']);
      const hucreler = [];
      for (let i = 0; i < satir; i++) {
        for (let j = 0; j < sutun; j++) {
          // Görünmeyen hücre boş kalır: sonuç matrisinin henüz hesaplanmamış hücreleri gibi.
          const gorunur = e[`g${i}${j}`] === undefined || sayiOf(e[`g${i}${j}`]) >= 0.5;
          hucreler.push({ i, j, deger: gorunur ? sayiOf(e[`v${i}${j}`]) : null });
        }
      }
      const basamak = typeof e['basamak'] === 'number' ? e['basamak'] : null;
      return {
        id,
        ad: yaziOf(e['ad']),
        satir,
        sutun,
        x: sayiOf(e['x']),
        y: sayiOf(e['y']),
        hucreler,
        opak: sayiOf(e['opacity'], 1),
        basamak,
        hucreGenislik: hucreGenisligi(e),
      };
    });
  const bul = (ad: string) => matrisler.find((m) => m.ad === ad);
  // Vurgular: bir matrisin bir satırı, bir sütunu ya da tek hücresi kırmızı çerçeveyle işaretlenir.
  const vurgular = Object.entries(frame)
    .filter(([id]) => id.startsWith('vurgu-'))
    .flatMap(([id, e]) => {
      const m = bul(yaziOf(e['matris']));
      if (!m) return [];
      const tip = yaziOf(e['tip']);
      const i = sayiOf(e['i']);
      const j = sayiOf(e['j']);
      const x = m.x + (tip === 'satir' ? 0 : j * m.hucreGenislik);
      const y = m.y + (tip === 'sutun' ? 0 : i * HUCRE.yukseklik);
      const genislik = tip === 'satir' ? m.sutun * m.hucreGenislik : m.hucreGenislik;
      const yukseklik = tip === 'sutun' ? m.satir * HUCRE.yukseklik : HUCRE.yukseklik;
      return [{ id, x, y, genislik, yukseklik, opak: sayiOf(e['opacity'], 1) }];
    });
  const isaretler = Object.entries(frame)
    .filter(([id]) => id.startsWith('isaret-'))
    .map(([id, e]) => ({ id, metin: yaziOf(e['metin']), x: sayiOf(e['x']), y: sayiOf(e['y']) }));
  const toplam = frame['toplam'];
  const ifade = toplam ? { metin: yaziOf(toplam['metin']), x: sayiOf(toplam['x']), y: sayiOf(toplam['y']), opak: sayiOf(toplam['opacity'], 1) } : null;
  return { matrisler, vurgular, isaretler, ifade };
}

// Hücrenin yazısı; çakışma testi de hücreye sığıp sığmadığını bundan ölçer.
export const hucreYazisi = (m: Pick<Matris, 'basamak'>, deger: number, dil: 'tr' | 'en'): string =>
  m.basamak === null ? sayi(deger, dil) : sabitSayi(deger, m.basamak, dil);

interface Props {
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  readonly dil: 'tr' | 'en';
}

export default function TezgahSahnesi({ frame, baslik, etiketler, dil }: Props) {
  const y = tezgahYerlesimi(frame);
  return (
    <svg viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`} role="img" aria-label={baslik} className="tezgah-sahnesi">
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      {y.matrisler.map((m) => {
        const w = m.sutun * m.hucreGenislik;
        const h = m.satir * HUCRE.yukseklik;
        return (
          <g key={m.id} opacity={m.opak}>
            {m.hucreler.map((c) => (
              <g key={`${c.i}-${c.j}`}>
                <rect
                  x={m.x + c.j * m.hucreGenislik}
                  y={m.y + c.i * HUCRE.yukseklik}
                  width={m.hucreGenislik}
                  height={HUCRE.yukseklik}
                  fill={c.deger === null ? RENK.levha : m.ad === 'C' ? RENK.toprak[1] : RENK.toprak[0]}
                  stroke={RENK.murekkep}
                  strokeOpacity={0.35}
                  strokeWidth={1}
                />
                {c.deger !== null && (
                  <text
                    x={m.x + c.j * m.hucreGenislik + m.hucreGenislik / 2}
                    y={m.y + c.i * HUCRE.yukseklik + HUCRE.yukseklik / 2 + 6}
                    textAnchor="middle"
                    className="tezgah-sayi"
                  >
                    {hucreYazisi(m, c.deger, dil)}
                  </text>
                )}
              </g>
            ))}
            {/* Köşeli parantezler: matrisin iki yanındaki mürekkep çizgileri */}
            <path
              d={`M${m.x - 4} ${m.y} h-6 v${h} h6 M${m.x + w + 4} ${m.y} h6 v${h} h-6`}
              fill="none"
              stroke={RENK.murekkep}
              strokeWidth={2.2}
            />
            <text x={m.x + w / 2} y={m.y - 12} textAnchor="middle" className="tezgah-ad">
              {etiketler[m.ad] ?? m.ad}
            </text>
            <text x={m.x + w / 2} y={m.y + h + 20} textAnchor="middle" className="sahne-etiketi">
              {m.satir} × {m.sutun}
            </text>
          </g>
        );
      })}
      {y.vurgular.map((v) => (
        <rect
          key={v.id}
          x={v.x + 1.5}
          y={v.y + 1.5}
          width={v.genislik - 3}
          height={v.yukseklik - 3}
          rx={4}
          fill="none"
          stroke={RENK.rota}
          strokeWidth={3}
          opacity={v.opak}
        />
      ))}
      {y.isaretler.map((s) => (
        <text key={s.id} x={s.x} y={s.y} textAnchor="middle" className="tezgah-isaret">
          {s.metin}
        </text>
      ))}
      {y.ifade && (
        <text x={y.ifade.x} y={y.ifade.y} className="tezgah-ifade" opacity={y.ifade.opak}>
          {y.ifade.metin}
        </text>
      )}
    </svg>
  );
}
