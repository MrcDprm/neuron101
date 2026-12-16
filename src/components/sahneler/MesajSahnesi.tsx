import type { SceneState, Value } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { sabitSayi } from '@/lib/bicim.ts';
import { dildeMi, dilYazisi } from '@/lib/sahne-dili.ts';
import { bantYerlesimi, YAZI, yaziGenisligi, type Ok, type Yazi } from './BantSahnesi.tsx';

// Mesaj sahnesi: solda promptun blokları alt alta, sağda modelin cevabı, altta prompt türlerinin oranları.
// Karar kaydı 010, bölüm 4. Varlıklar: mesaj-<ad>-<dil>-<sıra> bir prompt bloğu, cevap-<ad>-<dil> bir cevap,
// oran-<ad>-<sıra> bir oran çubuğu. Başlık yazıları ve oklar dizi bandındaki gibi yazi- ve ok- varlıklarıdır.
// Uzun metin kutunun genişliğine göre satırlara bölünür; kutu en çok enCok satır gösterir, gerisi üç noktayla
// kesilir. Cevabın tamamı sahnenin altındaki kutudadır.
export const SAHNE = { genislik: 560, yukseklik: 336 } as const;
export const METIN = { boy: 13, kod: 12, satir: 16, pay: 5, ad: 13, adBosluk: 8 } as const;
// Karakter başına genişlik, em olarak. Tahmin kısa kalırsa yazı kutudan taşar, uzun kalırsa satır biraz erken biter;
// bu yüzden ölçülenden biraz geniş. 2026-12-16'da tarayıcıda gerçek kayıtlarla ölçüldü: Schibsted Grotesk'te
// satır başına en geniş ortalama 0,54 em, Martian Mono'da her karakter 0,70 em.
const YAZI_EM = 0.6;
const MONO_EM = 0.71;
export const ORAN = { boy: 12, yazi: 13, aralik: 6 } as const;

const sayiOf = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const yaziOf = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

export const karakterGenisligi = (kod: boolean): number => (kod ? METIN.kod * MONO_EM : METIN.boy * YAZI_EM);

// Metni kutunun iç genişliğine sığan satırlara böler. Satır sonları korunur, boş satırlar atlanır; bir satıra
// sığmayan tek kelime bölünür. İlk satır girinti kadar kısadır: başında kutunun adı yazar. Satır sayısı enCok'u
// geçerse son satır üç noktayla biter.
export function satirlaraBol(metin: string, genislik: number, kod: boolean, enCokHam: number, girinti = 0): string[] {
  // Adımlar arasındaki geçişte sayılar ara değer alır: satır sınırı 14'ten 6'ya inerken 10,4 olabilir.
  const enCok = Math.max(1, Math.round(enCokHam));
  const kg = karakterGenisligi(kod);
  const sigan = Math.max(4, Math.floor(genislik / kg));
  const ilk = Math.max(4, Math.floor((genislik - girinti) / kg));
  const satirlar: string[] = [];
  const yer = () => (satirlar.length === 0 ? ilk : sigan);
  for (const paragraf of metin.split('\n')) {
    if (!paragraf.trim()) continue;
    let satir = '';
    for (let kelime of paragraf.trim().split(/\s+/)) {
      if (satir && satir.length + 1 + kelime.length <= yer()) {
        satir += ` ${kelime}`;
        continue;
      }
      if (satir) satirlar.push(satir);
      while (kelime.length > yer()) {
        const n = yer();
        satirlar.push(kelime.slice(0, n));
        kelime = kelime.slice(n);
      }
      satir = kelime;
    }
    if (satir) satirlar.push(satir);
  }
  if (satirlar.length <= enCok) return satirlar;
  const n = enCok === 1 ? ilk : sigan;
  const son = satirlar[enCok - 1]!;
  return [...satirlar.slice(0, enCok - 1), `${son.length + 2 > n ? son.slice(0, n - 2) : son} …`];
}

// Kutunun adı ilk satırın başında, metinden önce yazar; ilk satır bu kadar içeriden başlar.
export const adGirintisi = (ad: string): number => (ad ? yaziGenisligi(ad, METIN.ad) + METIN.adBosluk : 0);

// Kutunun yüksekliği: metnin satırları ve üstte, altta pay. Metni olmayan kutuda bile adın satırı vardır.
export const kutuYuksekligi = (satirSayisi: number): number => 2 * METIN.pay + Math.max(1, satirSayisi) * METIN.satir;

export type VurguTuru = 'dogru' | 'yanlis';
export interface Vurgu {
  readonly metin: string;
  readonly tur: VurguTuru;
}

export interface Kutu {
  readonly id: string;
  readonly tur: 'mesaj' | 'cevap';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly baslik: string;
  readonly satirlar: readonly string[];
  // Kesilmemiş metin; sahnenin altındaki kutu cevabın tamamını bundan yazar.
  readonly tam: string;
  readonly acik: boolean;
  readonly kod: boolean;
  readonly vurgular: readonly Vurgu[];
  readonly opak: number;
}

export interface Oran {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly metin: string;
  readonly deger: number;
  readonly vurgu: boolean;
  readonly opak: number;
}

function vurgulariOku(v: Value | undefined): Vurgu[] {
  try {
    const d = JSON.parse(yaziOf(v) || '[]') as unknown;
    if (!Array.isArray(d)) return [];
    return d.flatMap((x) => (Array.isArray(x) && typeof x[0] === 'string' && x[0] && (x[1] === 'dogru' || x[1] === 'yanlis') ? [{ metin: x[0], tur: x[1] as VurguTuru }] : []));
  } catch {
    return [];
  }
}

export const IC_PAY = 8;

export function mesajYerlesimi(frame: SceneState, etiketler: Readonly<Record<string, string>>, degerler: Readonly<Record<string, Value | undefined>>, dil: 'tr' | 'en') {
  const varliklar = Object.entries(frame).filter(([, e]) => dildeMi(e, dil));
  const kutular: Kutu[] = varliklar
    .filter(([id]) => id.startsWith('mesaj-') || id.startsWith('cevap-'))
    .map(([id, e]) => {
      const tur = id.startsWith('mesaj-') ? 'mesaj' : 'cevap';
      const kod = sayiOf(e['kod']) >= 0.5;
      const w = sayiOf(e['w'], 240);
      const tam = dilYazisi(e, dil);
      const baslik = yaziOf(e['baslik']);
      const satirlar = satirlaraBol(tam, w - 2 * IC_PAY, kod, sayiOf(e['enCok'], tur === 'cevap' ? 6 : 2), adGirintisi(baslik));
      return {
        id,
        tur,
        x: sayiOf(e['x']),
        y: sayiOf(e['y']),
        w,
        h: kutuYuksekligi(satirlar.length),
        baslik,
        satirlar,
        tam,
        acik: tur === 'cevap' || sayiOf(e['acik'], 1) >= 0.5,
        kod,
        vurgular: vurgulariOku(e['vurgular']),
        opak: sayiOf(e['opacity'], 1),
      } satisfies Kutu;
    });
  const oranlar: Oran[] = varliklar
    .filter(([id]) => id.startsWith('oran-'))
    .map(([id, e]) => ({
      id,
      x: sayiOf(e['x']),
      y: sayiOf(e['y']),
      w: sayiOf(e['w'], 120),
      metin: dilYazisi(e, dil),
      // Oran iki dilde farklı olabilir: degerTr ve degerEn alanları, yoksa deger.
      deger: Math.min(1, Math.max(0, sayiOf(e[dil === 'tr' ? 'degerTr' : 'degerEn'] ?? e['deger']))),
      vurgu: sayiOf(e['vurgu']) >= 0.5,
      opak: sayiOf(e['opacity'], 1),
    }));
  // Başlık yazıları ve oklar dizi bandındakiyle aynı varlıklardır; onların okuması kullanılır.
  const { yazilar, oklar } = bantYerlesimi(frame, etiketler, degerler, dil);
  return { kutular, oranlar, yazilar, oklar };
}

// Sahnede görünen cevapların tamamı, sırayla; oynatıcı bunları sahnenin altındaki kutuda gösterir.
// Kendin dene düğmelerinin promptu: konu kurucusu tam promptu istem-tr ve istem-en varlıklarına koyar; sahne
// bu varlıkları çizmez. Karar kaydı 010, bölüm 1.
export function sahnedekiIstem(frame: SceneState, dil: 'tr' | 'en'): { metin: string; not: string | null } | null {
  const e = frame[`istem-${dil}`];
  if (!e || typeof e['metin'] !== 'string' || !e['metin']) return null;
  return { metin: e['metin'], not: typeof e['not'] === 'string' ? e['not'] : null };
}

export function gorunenCevaplar(frame: SceneState, dil: 'tr' | 'en'): { baslik: string; metin: string }[] {
  return mesajYerlesimi(frame, {}, {}, dil)
    .kutular.filter((k) => k.tur === 'cevap' && k.opak > 0.05 && k.tam)
    .map((k) => ({ baslik: k.baslik, metin: k.tam }));
}

// Çakışma testinin kutuları. Oranın kutusu adı, çubuğu ve yüzdesini kapsar.
export const kutuKutusu = (k: Kutu) => ({ x: k.x, y: k.y, width: k.w, height: k.h });
// Türkçede yüzde işareti sayının önünde, İngilizcede arkasında yazılır.
export const oranYazisi = (o: Oran, dil: 'tr' | 'en') => (dil === 'tr' ? `%${sabitSayi(o.deger * 100, 0, dil)}` : `${sabitSayi(o.deger * 100, 0, dil)}%`);
export const ORAN_YUKSEKLIGI = ORAN.yazi + ORAN.aralik + ORAN.boy;
// Adı ayrılan genişliğe sığmazsa kutu da genişler; böylece çakışma testi taşan adı yakalar.
export const oranKutusu = (o: Oran) => ({ x: o.x, y: o.y, width: Math.max(o.w, yaziGenisligi(o.metin, ORAN.yazi)), height: ORAN_YUKSEKLIGI });
// Yüzde yazısına ayrılan yer; çubuk geri kalandadır.
const YUZDE_YERI = 40;

// Bir satırı vurguların geçtiği yerlerden parçalara böler.
export function parcalara(satir: string, vurgular: readonly Vurgu[]): { metin: string; tur: VurguTuru | null }[] {
  const parcalar: { metin: string; tur: VurguTuru | null }[] = [];
  let kalan = satir;
  while (kalan) {
    let ilk: { i: number; v: Vurgu } | null = null;
    for (const v of vurgular) {
      const i = kalan.indexOf(v.metin);
      if (i >= 0 && (ilk === null || i < ilk.i)) ilk = { i, v };
    }
    if (!ilk) {
      parcalar.push({ metin: kalan, tur: null });
      break;
    }
    if (ilk.i > 0) parcalar.push({ metin: kalan.slice(0, ilk.i), tur: null });
    parcalar.push({ metin: ilk.v.metin, tur: ilk.v.tur });
    kalan = kalan.slice(ilk.i + ilk.v.metin.length);
  }
  return parcalar;
}

interface Props {
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  readonly degerler: Readonly<Record<string, Value | undefined>>;
  readonly dil: 'tr' | 'en';
}

function KutuCizimi({ k }: { readonly k: Kutu }) {
  return (
    <g opacity={k.opak * (k.acik ? 1 : 0.5)}>
      <rect
        x={k.x}
        y={k.y}
        width={k.w}
        height={k.h}
        rx={4}
        fill={k.tur === 'cevap' ? '#fbfcf9' : k.acik ? RENK.toprak[0] : 'none'}
        stroke={RENK.murekkep}
        strokeWidth={k.acik ? 1.4 : 1.2}
        strokeDasharray={k.acik ? undefined : '5 4'}
      />
      {/* Ad ilk satırın içindedir: metin adın hemen arkasından başlar. Satır bölünürken ad için tahmini genişlik
          ayrılır; gerçek ad daha kısaysa ilk satırın sonunda biraz boşluk kalır, taşmaz. */}
      {(k.satirlar.length ? k.satirlar : ['']).map((s, i) => (
        <text key={i} x={k.x + IC_PAY} y={k.y + METIN.pay + 12 + i * METIN.satir} className={k.kod ? 'mesaj-kod' : 'mesaj-metni'}>
          {i === 0 && k.baslik && <tspan className="mesaj-adi">{k.baslik}</tspan>}
          <tspan dx={i === 0 && k.baslik ? METIN.adBosluk : 0}>
            {parcalara(s, k.vurgular).map((p, j) =>
              p.tur ? (
                <tspan key={j} className={`mesaj-${p.tur}`}>
                  {p.metin}
                </tspan>
              ) : (
                p.metin
              ),
            )}
          </tspan>
        </text>
      ))}
    </g>
  );
}

export default function MesajSahnesi({ frame, baslik, etiketler, degerler, dil }: Props) {
  const y = mesajYerlesimi(frame, etiketler, degerler, dil);
  return (
    <svg viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`} role="img" aria-label={baslik} className="mesaj-sahnesi">
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      {y.oklar.map((o: Ok) => {
        const aci = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
        const uc = (d: number) => `${(o.x2 - 8 * Math.cos(aci + d)).toFixed(1)} ${(o.y2 - 8 * Math.sin(aci + d)).toFixed(1)}`;
        return (
          <g key={o.id} opacity={o.opak}>
            <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={RENK.murekkep} strokeWidth={1.6} />
            <path d={`M${uc(0.45)} L${o.x2} ${o.y2} L${uc(-0.45)}`} fill="none" stroke={RENK.murekkep} strokeWidth={1.6} />
          </g>
        );
      })}
      {y.kutular.map((k) => (
        <KutuCizimi key={k.id} k={k} />
      ))}
      {y.oranlar.map((o) => {
        const uzunluk = o.w - YUZDE_YERI;
        const cy = o.y + ORAN.yazi + ORAN.aralik;
        return (
          <g key={o.id} opacity={o.opak}>
            <text x={o.x} y={o.y + ORAN.yazi - 2} className={o.vurgu ? 'sahne-etiketi secili' : 'sahne-etiketi'}>
              {o.metin}
            </text>
            <rect x={o.x} y={cy} width={uzunluk} height={ORAN.boy} fill="none" stroke={RENK.murekkep} strokeOpacity={0.25} />
            <rect x={o.x} y={cy} width={uzunluk * o.deger} height={ORAN.boy} fill={o.vurgu ? RENK.rota : RENK.toprak[3]} />
            <text x={o.x + uzunluk + 6} y={cy + 10} className="bant-kimlik">
              {oranYazisi(o, dil)}
            </text>
          </g>
        );
      })}
      {y.yazilar.map((t: Yazi) => (
        <text key={t.id} x={t.x} y={t.y} textAnchor={t.hiza} className={t.boy === YAZI.kucuk ? 'sahne-etiketi' : 'duzlem-etiketi'} opacity={t.opak}>
          {t.metin}
        </text>
      ))}
    </svg>
  );
}
