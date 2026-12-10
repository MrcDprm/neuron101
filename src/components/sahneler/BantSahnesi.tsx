import type { SceneState, Value } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { doldur, sabitSayi } from '@/lib/bicim.ts';
import { dildeMi, dilYazisi } from '@/lib/sahne-dili.ts';

// Dizi bandı: bir şeridin üstünde yan yana token kartları, bir zaman serisinin çizgisi, kartları ya da seriyi
// saran pencereler ve sonraki token için olasılık çubukları. Karar kaydı 008, bölüm 3. Kartın üstünde metni, altında
// kimlik numarası yazar; pencerede girdi rota kırmızısı, hedef pirinç renklidir.
export const SAHNE = { genislik: 560, yukseklik: 336 } as const;
export const KART = { boy: 30, yazi: 14, pay: 12, altYazi: 12 } as const;
export const YAZI = { boy: 15, kucuk: 13 } as const;
// Martian Mono'da karakter başına genişlik, em olarak; ölçmeden biraz geniş.
const MONO_EM = 0.64;
// İtalik arayüz yazısında karakter başına genişlik, em olarak.
const YAZI_EM = 0.6;

const sayiOf = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const yaziOf = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

export type KartTuru = 'kagit' | 'girdi' | 'hedef' | 'secili' | 'soluk' | 'yeni';
const KART_TURLERI: readonly KartTuru[] = ['kagit', 'girdi', 'hedef', 'secili', 'soluk', 'yeni'];
const KART_DOLGU: Record<KartTuru, string> = {
  kagit: RENK.levha,
  girdi: '#efd9d2',
  hedef: '#f3e6bd',
  secili: RENK.rota,
  soluk: RENK.levha,
  yeni: '#dbe6ee',
};

// Bir metnin kartı ne kadar geniş olur; konu yerleşiminde ve çakışma testinde aynı hesap.
export const kartGenisligi = (metin: string): number => Math.max(KART.boy, Math.ceil(metin.length * KART.yazi * MONO_EM) + KART.pay);
export const yaziGenisligi = (metin: string, boy: number = YAZI.boy): number => metin.length * boy * YAZI_EM;

export interface Kart {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly metin: string;
  readonly alt: string;
  readonly tur: KartTuru;
  readonly opak: number;
}

export interface Seri {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly v: readonly number[];
  readonly yMin: number;
  readonly yMax: number;
  // Bu sıradan sonraki değerler test kısmıdır, göl mavisiyle çizilir; −1 ise ayrım yoktur.
  readonly kesim: number;
  readonly opak: number;
}

export interface Pencere {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly tur: 'girdi' | 'hedef';
  readonly opak: number;
}

export interface Cubuk {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  // Değer 1 iken çubuğun uzunluğu; yazı çubuğun solunda, değer sağında yazar.
  readonly uzunluk: number;
  readonly deger: number;
  readonly metin: string;
  readonly vurgu: boolean;
  readonly opak: number;
}

export interface Yazi {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly metin: string;
  readonly hiza: 'start' | 'middle' | 'end';
  readonly boy: number;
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

export const CUBUK = { boy: 14, yaziPayi: 8 } as const;

export function bantYerlesimi(frame: SceneState, etiketler: Readonly<Record<string, string>>, degerler: Readonly<Record<string, Value | undefined>>, dil: 'tr' | 'en') {
  const varliklar = Object.entries(frame).filter(([, e]) => dildeMi(e, dil));
  const tur = (onek: string) => varliklar.filter(([id]) => id.startsWith(onek));
  const kartlar: Kart[] = tur('token-').map(([id, e]) => {
    const metin = dilYazisi(e, dil);
    const t = yaziOf(e['tur']) as KartTuru;
    return {
      id,
      x: sayiOf(e['x']),
      y: sayiOf(e['y']),
      w: sayiOf(e['w'], kartGenisligi(metin)),
      metin,
      alt: yaziOf(e['alt']),
      tur: KART_TURLERI.includes(t) ? t : 'kagit',
      opak: sayiOf(e['opacity'], 1),
    };
  });
  const seriler: Seri[] = tur('seri-').map(([id, e]) => ({
    id,
    x: sayiOf(e['x']),
    y: sayiOf(e['y']),
    w: sayiOf(e['w']),
    h: sayiOf(e['h']),
    v: yaziOf(e['v'])
      .split(',')
      .filter((s) => s !== '')
      .map(Number),
    yMin: sayiOf(e['yMin']),
    yMax: sayiOf(e['yMax'], 1),
    kesim: sayiOf(e['kesim'], -1),
    opak: sayiOf(e['opacity'], 1),
  }));
  const pencereler: Pencere[] = tur('pencere-').map(([id, e]) => ({
    id,
    x: sayiOf(e['x']),
    y: sayiOf(e['y']),
    w: sayiOf(e['w']),
    h: sayiOf(e['h']),
    tur: yaziOf(e['tur']) === 'hedef' ? 'hedef' : 'girdi',
    opak: sayiOf(e['opacity'], 1),
  }));
  const cubuklar: Cubuk[] = tur('olasilik-').map(([id, e]) => ({
    id,
    x: sayiOf(e['x']),
    y: sayiOf(e['y']),
    uzunluk: sayiOf(e['uzunluk'], 160),
    deger: Math.min(1, Math.max(0, sayiOf(e['deger']))),
    metin: dilYazisi(e, dil),
    vurgu: sayiOf(e['vurgu']) >= 0.5,
    opak: sayiOf(e['opacity'], 1),
  }));
  const metinOf = (e: Readonly<Record<string, Value>>) => {
    const anahtar = yaziOf(e['etiket']);
    return anahtar ? doldur(etiketler[anahtar] ?? '', degerler, dil) : dilYazisi(e, dil);
  };
  const yazilar: Yazi[] = tur('yazi-')
    .map(([id, e]) => {
      const h = yaziOf(e['hiza']);
      return {
        id,
        x: sayiOf(e['x']),
        y: sayiOf(e['y']),
        metin: metinOf(e),
        hiza: (h === 'start' || h === 'end' ? h : 'middle') as Yazi['hiza'],
        boy: yaziOf(e['boy']) === 'kucuk' ? YAZI.kucuk : YAZI.boy,
        opak: sayiOf(e['opacity'], 1),
      };
    })
    .filter((y) => y.metin);
  const oklar: Ok[] = tur('ok-').map(([id, e]) => ({
    id,
    x1: sayiOf(e['x1']),
    y1: sayiOf(e['y1']),
    x2: sayiOf(e['x2']),
    y2: sayiOf(e['y2']),
    opak: sayiOf(e['opacity'], 1),
  }));
  return { kartlar, seriler, pencereler, cubuklar, yazilar, oklar };
}

// Çakışma testinin kutuları: kart, altındaki numara dahil; yazı; çubuk, solundaki adı ve sağındaki sayısı dahil.
export const kartKutusu = (k: Kart) => ({
  x: k.x,
  y: k.y,
  width: k.w,
  height: KART.boy + (k.alt ? KART.altYazi + 6 : 0),
});
export function yaziKutusu(y: Yazi) {
  const w = yaziGenisligi(y.metin, y.boy);
  const x = y.hiza === 'start' ? y.x : y.hiza === 'end' ? y.x - w : y.x - w / 2;
  return { x, y: y.y - y.boy + 1, width: w, height: y.boy + 4 };
}
export const cubukYazisi = (c: Cubuk, dil: 'tr' | 'en') => `${sabitSayi(c.deger * 100, 0, dil)}`;
export function cubukKutusu(c: Cubuk, dil: 'tr' | 'en') {
  const sol = kartGenisligi(c.metin) + CUBUK.yaziPayi;
  const sag = CUBUK.yaziPayi + yaziGenisligi(cubukYazisi(c, dil), YAZI.kucuk);
  return {
    x: c.x - sol,
    y: c.y,
    width: sol + c.uzunluk + sag,
    height: CUBUK.boy,
  };
}

interface Props {
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  readonly degerler: Readonly<Record<string, Value | undefined>>;
  readonly dil: 'tr' | 'en';
}

function seriYolu(s: Seri, bas: number, son: number): string {
  const n = s.v.length;
  const px = (i: number) => s.x + (n > 1 ? (i / (n - 1)) * s.w : s.w / 2);
  const py = (v: number) => s.y + s.h - ((Math.min(s.yMax, Math.max(s.yMin, v)) - s.yMin) / (s.yMax - s.yMin || 1)) * s.h;
  const parcalar: string[] = [];
  for (let i = bas; i <= son && i < n; i++) parcalar.push(`${i === bas ? 'M' : 'L'}${px(i).toFixed(1)} ${py(s.v[i]!).toFixed(1)}`);
  return parcalar.join(' ');
}

export default function BantSahnesi({ frame, baslik, etiketler, degerler, dil }: Props) {
  const y = bantYerlesimi(frame, etiketler, degerler, dil);
  return (
    <svg viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`} role="img" aria-label={baslik} className="bant-sahnesi">
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      {y.seriler.map((s) => {
        const kesik = s.kesim >= 0 && s.kesim < s.v.length;
        return (
          <g key={s.id} opacity={s.opak}>
            <line x1={s.x} y1={s.y + s.h} x2={s.x + s.w} y2={s.y + s.h} stroke={RENK.murekkep} strokeWidth={1.2} opacity={0.5} />
            <path d={seriYolu(s, 0, kesik ? s.kesim : s.v.length - 1)} fill="none" stroke={RENK.murekkep} strokeWidth={1.8} />
            {kesik && <path d={seriYolu(s, s.kesim, s.v.length - 1)} fill="none" stroke={RENK.gol} strokeWidth={1.8} />}
          </g>
        );
      })}
      {y.pencereler.map((p) => (
        <rect
          key={p.id}
          x={p.x}
          y={p.y}
          width={p.w}
          height={p.h}
          rx={5}
          fill={p.tur === 'girdi' ? RENK.rota : RENK.pirinc}
          fillOpacity={0.12}
          stroke={p.tur === 'girdi' ? RENK.rota : RENK.pirinc}
          strokeWidth={2.2}
          opacity={p.opak}
        />
      ))}
      {y.oklar.map((o) => {
        const aci = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
        const uc = (d: number) => `${(o.x2 - 8 * Math.cos(aci + d)).toFixed(1)} ${(o.y2 - 8 * Math.sin(aci + d)).toFixed(1)}`;
        return (
          <g key={o.id} opacity={o.opak}>
            <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={RENK.murekkep} strokeWidth={1.6} />
            <path d={`M${uc(0.45)} L${o.x2} ${o.y2} L${uc(-0.45)}`} fill="none" stroke={RENK.murekkep} strokeWidth={1.6} />
          </g>
        );
      })}
      {y.kartlar.map((k) => (
        <g key={k.id} opacity={k.opak * (k.tur === 'soluk' ? 0.45 : 1)}>
          <rect
            x={k.x}
            y={k.y}
            width={k.w}
            height={KART.boy}
            rx={5}
            fill={KART_DOLGU[k.tur]}
            stroke={k.tur === 'secili' ? RENK.rota : RENK.murekkep}
            strokeWidth={1.4}
            strokeDasharray={k.tur === 'soluk' ? '4 3' : undefined}
          />
          <text x={k.x + k.w / 2} y={k.y + 20} textAnchor="middle" className={k.tur === 'secili' ? 'bant-token secili' : 'bant-token'}>
            {k.metin}
          </text>
          {k.alt && (
            <text x={k.x + k.w / 2} y={k.y + KART.boy + KART.altYazi + 2} textAnchor="middle" className="bant-kimlik">
              {k.alt}
            </text>
          )}
        </g>
      ))}
      {y.cubuklar.map((c) => (
        <g key={c.id} opacity={c.opak}>
          <text x={c.x - CUBUK.yaziPayi} y={c.y + 12} textAnchor="end" className="bant-token">
            {c.metin}
          </text>
          <rect x={c.x} y={c.y} width={c.uzunluk} height={CUBUK.boy} fill="none" stroke={RENK.murekkep} strokeOpacity={0.25} />
          <rect x={c.x} y={c.y} width={c.uzunluk * c.deger} height={CUBUK.boy} fill={c.vurgu ? RENK.rota : RENK.toprak[2]} />
          <text x={c.x + c.uzunluk + CUBUK.yaziPayi} y={c.y + 12} className="bant-kimlik">
            {cubukYazisi(c, dil)}
          </text>
        </g>
      ))}
      {y.yazilar.map((t) => (
        <text key={t.id} x={t.x} y={t.y} textAnchor={t.hiza} className={t.boy === YAZI.kucuk ? 'sahne-etiketi' : 'duzlem-etiketi'} opacity={t.opak}>
          {t.metin}
        </text>
      ))}
    </svg>
  );
}
