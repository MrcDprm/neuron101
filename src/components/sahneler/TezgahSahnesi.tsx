import type { SceneState, Value } from '@root101/cekirdek';
import { RENK, toprakTonu } from '@neuron101/cizim';
import { sabitSayi, sayi } from '@/lib/bicim.ts';
import { dildeMi } from '@/lib/sahne-dili.ts';

// Matris tezgahı: sayı hücrelerinden matrisler, satır ve sütun vurguları, dolan sonuç hücreleri.
// Sahne masadaki sahne alanının oranındadır; telefonda da hücreler okunur boyda kalır, kamera gerekmez.
export const SAHNE = { genislik: 560, yukseklik: 320 } as const;
export const HUCRE = { genislik: 54, yukseklik: 44 } as const;
export const YAZI_BOYU = 18;
// Isı matrisinin küçük hücre yazısı ve satır ile sütun adlarının yazı boyu.
export const KUCUK_YAZI = 12;
export const AD_YAZI = 13;
// İtalik arayüz yazısında karakter başına genişlik, em olarak.
const AD_EM = 0.6;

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
  readonly hucreler: readonly { readonly i: number; readonly j: number; readonly deger: number | null; readonly maske: boolean }[];
  readonly opak: number;
  // Hücredeki sayının ondalık basamağı; verilmezse tam sayılar ondalıksız, ötekiler iki ondalıkla yazılır.
  readonly basamak: number | null;
  // Hücrenin genişliği; verilmezse HUCRE.genislik. 54 piksellik hücreye üç karakter rahat sığar. −1,3 gibi dört
  // karakterli sayılar 64 piksel ister: dar hücrede yan yana iki sayı, 16,3 ile 29,8 gibi, tek sayı gibi okunur.
  readonly hucreGenislik: number;
  readonly hucreYukseklik: number;
  // Diziler ünitesi, karar kaydı 008: dikkat ağırlıkları ısı haritası olarak. isi açıksa hücre toprak tonlarıyla,
  // değeri isiEnCok'a oranla koyu boyanır. kucuk açıksa sayı 12 piksel yazılır. Satır ve sütun adları | ile
  // ayrılmış yazıdır; sütun adları matrisin üstünde dik yazılır, matrisin adı o zaman alta iner. Maskeli hücre
  // taranır ve sayı yazmaz.
  readonly isi: boolean;
  readonly isiEnCok: number;
  readonly kucuk: boolean;
  readonly satirAdlari: readonly string[];
  readonly sutunAdlari: readonly string[];
}

const adlar = (v: Value | undefined): string[] => (typeof v === 'string' && v ? v.split('|') : []);
export const adGenisligi = (metin: string): number => metin.length * AD_YAZI * AD_EM;
const enGenis = (a: readonly string[]) => Math.max(0, ...a.map(adGenisligi));

export interface Kutu {
  readonly x: number;
  readonly y: number;
  readonly genislik: number;
  readonly yukseklik: number;
}

// Matrisin kapladığı alan: üstteki adı ve alttaki boyut yazısı dahil. Sütun adları varsa üstte onlar durur;
// satır adları matrisin solunda.
export function matrisKutusu(m: Matris): Kutu {
  const sol = m.satirAdlari.length ? enGenis(m.satirAdlari) + 14 : 8;
  const ust = m.sutunAdlari.length ? enGenis(m.sutunAdlari) + 8 : 30;
  return { x: m.x - sol, y: m.y - ust, genislik: m.sutun * m.hucreGenislik + sol + 8, yukseklik: m.satir * m.hucreYukseklik + ust + 26 };
}

// Hücre anahtarı: on ve üstü satır ya da sütun için v1_12 biçimi; eski konular v12 biçimini kullanır.
const hucreAl = (e: Readonly<Record<string, Value>>, harf: string, i: number, j: number) => e[`${harf}${i}_${j}`] ?? e[`${harf}${i}${j}`];

export function tezgahYerlesimi(frame: SceneState, dil: 'tr' | 'en' = 'tr') {
  const varliklar = Object.entries(frame).filter(([, e]) => dildeMi(e, dil));
  const matrisler: Matris[] = varliklar
    .filter(([id]) => id.startsWith('matris-'))
    .map(([id, e]) => {
      const satir = sayiOf(e['satir']);
      const sutun = sayiOf(e['sutun']);
      const hucreler = [];
      for (let i = 0; i < satir; i++) {
        for (let j = 0; j < sutun; j++) {
          // Görünmeyen hücre boş kalır: sonuç matrisinin henüz hesaplanmamış hücreleri gibi.
          const g = hucreAl(e, 'g', i, j);
          const gorunur = g === undefined || sayiOf(g) >= 0.5;
          hucreler.push({ i, j, deger: gorunur ? sayiOf(hucreAl(e, 'v', i, j)) : null, maske: sayiOf(hucreAl(e, 'm', i, j)) >= 0.5 });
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
        hucreYukseklik: sayiOf(e['hucreYukseklik'], HUCRE.yukseklik),
        isi: sayiOf(e['isi']) >= 0.5,
        isiEnCok: sayiOf(e['isiEnCok'], 1) || 1,
        kucuk: sayiOf(e['kucuk']) >= 0.5,
        satirAdlari: adlar(e['satirAd']),
        sutunAdlari: adlar(e['sutunAd']),
      };
    });
  const bul = (ad: string) => matrisler.find((m) => m.ad === ad);
  // Vurgular: bir matrisin bir satırı, bir sütunu ya da tek hücresi kırmızı çerçeveyle işaretlenir.
  const vurgular = varliklar
    .filter(([id]) => id.startsWith('vurgu-'))
    .flatMap(([id, e]) => {
      const m = bul(yaziOf(e['matris']));
      if (!m) return [];
      const tip = yaziOf(e['tip']);
      const i = sayiOf(e['i']);
      const j = sayiOf(e['j']);
      const x = m.x + (tip === 'satir' ? 0 : j * m.hucreGenislik);
      const y = m.y + (tip === 'sutun' ? 0 : i * m.hucreYukseklik);
      const genislik = tip === 'satir' ? m.sutun * m.hucreGenislik : m.hucreGenislik;
      const yukseklik = tip === 'sutun' ? m.satir * m.hucreYukseklik : m.hucreYukseklik;
      return [{ id, x, y, genislik, yukseklik, opak: sayiOf(e['opacity'], 1) }];
    });
  const isaretler = varliklar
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
  const y = tezgahYerlesimi(frame, dil);
  return (
    <svg viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`} role="img" aria-label={baslik} className="tezgah-sahnesi">
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      {y.matrisler.map((m) => {
        const w = m.sutun * m.hucreGenislik;
        const h = m.satir * m.hucreYukseklik;
        return (
          <g key={m.id} opacity={m.opak}>
            {m.hucreler.map((c) => {
              const [cx, cy] = [m.x + c.j * m.hucreGenislik, m.y + c.i * m.hucreYukseklik];
              const doygun = m.isi && c.deger !== null ? Math.min(1, Math.max(0, c.deger / m.isiEnCok)) : 0;
              return (
                <g key={`${c.i}-${c.j}`}>
                  <rect
                    x={cx}
                    y={cy}
                    width={m.hucreGenislik}
                    height={m.hucreYukseklik}
                    fill={c.deger === null || c.maske ? RENK.levha : m.isi ? toprakTonu(doygun) : m.ad === 'C' ? RENK.toprak[1] : RENK.toprak[0]}
                    stroke={RENK.murekkep}
                    strokeOpacity={0.35}
                    strokeWidth={1}
                  />
                  {c.maske && <path d={`M${cx + 4} ${cy + m.hucreYukseklik - 4} L${cx + m.hucreGenislik - 4} ${cy + 4}`} stroke={RENK.murekkep} strokeOpacity={0.35} strokeWidth={1.2} />}
                  {c.deger !== null && !c.maske && (
                    <text
                      x={cx + m.hucreGenislik / 2}
                      y={cy + m.hucreYukseklik / 2 + (m.kucuk ? 4 : 6)}
                      textAnchor="middle"
                      className={`tezgah-sayi${m.kucuk ? ' kucuk' : ''}${doygun > 0.7 ? ' acik' : ''}`}
                    >
                      {hucreYazisi(m, c.deger, dil)}
                    </text>
                  )}
                </g>
              );
            })}
            {m.satirAdlari.map((a, i) => (
              <text key={`sa${i}`} x={m.x - 14} y={m.y + i * m.hucreYukseklik + m.hucreYukseklik / 2 + 4} textAnchor="end" className="tezgah-adi">
                {a}
              </text>
            ))}
            {m.sutunAdlari.map((a, j) => {
              const [ax, ay] = [m.x + j * m.hucreGenislik + m.hucreGenislik / 2 + 4, m.y - 8];
              return (
                <text key={`su${j}`} x={ax} y={ay} transform={`rotate(-90 ${ax} ${ay})`} className="tezgah-adi">
                  {a}
                </text>
              );
            })}
            {/* Köşeli parantezler: matrisin iki yanındaki mürekkep çizgileri */}
            <path
              d={`M${m.x - 4} ${m.y} h-6 v${h} h6 M${m.x + w + 4} ${m.y} h6 v${h} h-6`}
              fill="none"
              stroke={RENK.murekkep}
              strokeWidth={2.2}
            />
            {m.sutunAdlari.length > 0 ? (
              <text x={m.x + w / 2} y={m.y + h + 20} textAnchor="middle" className="tezgah-ad">
                {etiketler[m.ad] ?? m.ad}
              </text>
            ) : (
              <>
                <text x={m.x + w / 2} y={m.y - 12} textAnchor="middle" className="tezgah-ad">
                  {etiketler[m.ad] ?? m.ad}
                </text>
                <text x={m.x + w / 2} y={m.y + h + 20} textAnchor="middle" className="sahne-etiketi">
                  {m.satir} × {m.sutun}
                </text>
              </>
            )}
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
