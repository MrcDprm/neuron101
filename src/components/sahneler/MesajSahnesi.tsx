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
// Yapay zeka araçları ünitesi, karar kaydı 011, bölüm 6: blokların çeşidi vardır, araç tanımı, araç çağrısı, araç
// sonucu, bellek notu, bulunan parça ve sohbet balonları ayrı renkle çizilir. Ek varlıklar: gorsel-<ad> bir resim,
// ses-<ad>-<dil> bir ses dalgası, serit-<ad> parçalı bir şerit, cerceve-<ad> genel bir sohbet penceresi.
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

// Blok çeşitleri ve renkleri. Şeritli çeşitlerde kutunun solunda ince renkli bir çizgi vardır.
export const CESITLER = ['duz', 'arac', 'cagri', 'sonuc', 'not', 'parca', 'kullanici', 'asistan'] as const;
export type Cesit = (typeof CESITLER)[number];
const CESIT_RENGI: Readonly<Record<Cesit, { dolgu: string; serit?: string }>> = {
  duz: { dolgu: RENK.toprak[0] },
  arac: { dolgu: RENK.uzakTepe },
  cagri: { dolgu: '#fbfcf9', serit: RENK.gol },
  sonuc: { dolgu: '#fbfcf9', serit: RENK.pirinc },
  not: { dolgu: RENK.toprak[1] },
  parca: { dolgu: '#fbfcf9', serit: RENK.toprak[3] },
  kullanici: { dolgu: RENK.toprak[1] },
  asistan: { dolgu: '#fbfcf9' },
};
const cesitOf = (v: Value | undefined): Cesit => (CESITLER as readonly string[]).includes(yaziOf(v)) ? (yaziOf(v) as Cesit) : 'duz';
export interface Vurgu {
  readonly metin: string;
  readonly tur: VurguTuru;
}

export interface Kutu {
  readonly id: string;
  readonly tur: 'mesaj' | 'cevap';
  readonly cesit: Cesit;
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
  // Yüzde yerine yazılacak değer, örneğin 0,82 benzerlik ya da 1.240 token.
  readonly yazi: string | null;
  readonly opak: number;
}

export interface Gorsel {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly href: string;
  readonly opak: number;
}

// Ses dalgası: tepeler 0 ile 1 arasında, eşit aralıklı. Sesin kendisi sahnenin altındaki oynatıcıda çalar.
export interface Dalga {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly tepeler: readonly number[];
  readonly src: string;
  readonly baslik: string;
  readonly opak: number;
}

// Parçalı şerit: n eşit parça, vurgu sıradaki parça kırmızı. Uzun belgenin paragrafları böyle çizilir.
export interface Serit {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly n: number;
  readonly vurgu: number;
  readonly opak: number;
}

// Genel sohbet penceresi: başlık çubuğu, içerik alanı ve altta yazı satırı. Hiçbir ürünün ekranını taklit etmez.
export interface Cerceve {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly baslik: string;
  readonly ipucu: string;
  readonly opak: number;
}
export const CERCEVE = { ust: 22, alt: 26 } as const;

function sayilariOku(v: Value | undefined): number[] {
  try {
    const d = JSON.parse(yaziOf(v) || '[]') as unknown;
    return Array.isArray(d) ? d.filter((x): x is number => typeof x === 'number').map((x) => Math.min(1, Math.max(0, x))) : [];
  } catch {
    return [];
  }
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
        cesit: cesitOf(e['cesit']),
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
      yazi: typeof e[dil === 'tr' ? 'yaziTr' : 'yaziEn'] === 'string' ? (e[dil === 'tr' ? 'yaziTr' : 'yaziEn'] as string) : null,
      opak: sayiOf(e['opacity'], 1),
    }));
  const kutu = (e: Readonly<Record<string, Value>>) => ({ x: sayiOf(e['x']), y: sayiOf(e['y']), w: sayiOf(e['w']), h: sayiOf(e['h']), opak: sayiOf(e['opacity'], 1) });
  const gorseller: Gorsel[] = varliklar.filter(([id]) => id.startsWith('gorsel-')).map(([id, e]) => ({ id, ...kutu(e), href: yaziOf(e['href']) }));
  const dalgalar: Dalga[] = varliklar
    .filter(([id]) => id.startsWith('ses-'))
    .map(([id, e]) => ({ id, ...kutu(e), tepeler: sayilariOku(e['tepeler']), src: yaziOf(e['src']), baslik: yaziOf(e['baslik']) }));
  const seritler: Serit[] = varliklar
    .filter(([id]) => id.startsWith('serit-'))
    .map(([id, e]) => ({ id, ...kutu(e), n: Math.max(1, Math.round(sayiOf(e['n'], 1))), vurgu: Math.round(sayiOf(e['vurgu'], -1)) }));
  const cerceveler: Cerceve[] = varliklar
    .filter(([id]) => id.startsWith('cerceve-'))
    .map(([id, e]) => ({ id, ...kutu(e), baslik: dilYazisi(e, dil), ipucu: yaziOf(e[dil === 'tr' ? 'ipucuTr' : 'ipucuEn']) }));
  // Başlık yazıları ve oklar dizi bandındakiyle aynı varlıklardır; onların okuması kullanılır.
  const { yazilar, oklar } = bantYerlesimi(frame, etiketler, degerler, dil);
  return { kutular, oranlar, gorseller, dalgalar, seritler, cerceveler, yazilar, oklar };
}

// Sahnede görünen sesler; oynatıcı her biri için sahnenin altına bir ses çalar koyar.
export function sahnedekiSesler(frame: SceneState, dil: 'tr' | 'en'): { baslik: string; src: string }[] {
  return mesajYerlesimi(frame, {}, {}, dil)
    .dalgalar.filter((d) => d.opak > 0.05 && d.src)
    .map((d) => ({ baslik: d.baslik, src: d.src }));
}

// Sahnede görünen cevapların tamamı, sırayla; oynatıcı bunları sahnenin altındaki kutuda gösterir.
// Kendin dene düğmelerinin promptu: konu kurucusu tam promptu istem-tr ve istem-en varlıklarına koyar; sahne
// bu varlıkları çizmez. Karar kaydı 010, bölüm 1.
export function sahnedekiIstem(frame: SceneState, dil: 'tr' | 'en'): { metin: string; not: string | null } | null {
  const e = frame[`istem-${dil}`];
  // Metni boş istem yalnızca kayıt notunu taşır: prompt adrese sığmayacak kadar uzunsa ya da metin değilse.
  const metin = typeof e?.['metin'] === 'string' ? e['metin'] : '';
  const not = typeof e?.['not'] === 'string' && e['not'] ? e['not'] : null;
  return metin || not ? { metin, not } : null;
}

export function gorunenCevaplar(frame: SceneState, dil: 'tr' | 'en'): { baslik: string; metin: string }[] {
  return mesajYerlesimi(frame, {}, {}, dil)
    .kutular.filter((k) => k.tur === 'cevap' && k.opak > 0.05 && k.tam)
    .map((k) => ({ baslik: k.baslik, metin: k.tam }));
}

// Çakışma testinin kutuları. Oranın kutusu adı, çubuğu ve yüzdesini kapsar.
export const kutuKutusu = (k: Kutu) => ({ x: k.x, y: k.y, width: k.w, height: k.h });
// Türkçede yüzde işareti sayının önünde, İngilizcede arkasında yazılır.
export const oranYazisi = (o: Oran, dil: 'tr' | 'en') => o.yazi ?? (dil === 'tr' ? `%${sabitSayi(o.deger * 100, 0, dil)}` : `${sabitSayi(o.deger * 100, 0, dil)}%`);
export const ORAN_YUKSEKLIGI = ORAN.yazi + ORAN.aralik + ORAN.boy;
// Adı ayrılan genişliğe sığmazsa kutu da genişler; böylece çakışma testi taşan adı yakalar.
export const oranKutusu = (o: Oran) => ({ x: o.x, y: o.y, width: Math.max(o.w, yaziGenisligi(o.metin, ORAN.yazi)), height: ORAN_YUKSEKLIGI });
// Değer yazısına ayrılan yer; çubuk geri kalandadır. Yüzde için 40 piksel yeter; dolar gibi uzun yazılarda yer,
// 12 piksellik eşit genişlikli yazının boyuna göre büyür.
const YUZDE_YERI = 40;
const degerYeri = (yazi: string) => Math.max(YUZDE_YERI, Math.ceil(yazi.length * 12 * 0.62) + 8);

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
  const renk = CESIT_RENGI[k.cesit];
  return (
    <g opacity={k.opak * (k.acik ? 1 : 0.5)}>
      <rect
        x={k.x}
        y={k.y}
        width={k.w}
        height={k.h}
        rx={4}
        fill={k.tur === 'cevap' ? '#fbfcf9' : k.acik ? renk.dolgu : 'none'}
        stroke={RENK.murekkep}
        strokeWidth={k.acik ? 1.4 : 1.2}
        strokeDasharray={k.acik ? undefined : '5 4'}
      />
      {renk.serit && k.acik && <rect x={k.x + 1.5} y={k.y + 3} width={3} height={k.h - 6} rx={1.5} fill={renk.serit} />}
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
      {y.cerceveler.map((c) => (
        <g key={c.id} opacity={c.opak}>
          <rect x={c.x} y={c.y} width={c.w} height={c.h} rx={8} fill="#fbfcf9" stroke={RENK.murekkep} strokeWidth={1.4} />
          <line x1={c.x} y1={c.y + CERCEVE.ust} x2={c.x + c.w} y2={c.y + CERCEVE.ust} stroke={RENK.murekkep} strokeOpacity={0.3} />
          <text x={c.x + 12} y={c.y + 15} className="sahne-etiketi">
            {c.baslik}
          </text>
          <rect x={c.x + 10} y={c.y + c.h - CERCEVE.alt + 4} width={c.w - 20} height={CERCEVE.alt - 10} rx={8} fill="none" stroke={RENK.murekkep} strokeOpacity={0.35} />
          <text x={c.x + 20} y={c.y + c.h - 10} className="sahne-etiketi soluk">
            {c.ipucu}
          </text>
        </g>
      ))}
      {y.kutular.map((k) => (
        <KutuCizimi key={k.id} k={k} />
      ))}
      {y.gorseller.map((g) => (
        <g key={g.id} opacity={g.opak}>
          <image href={g.href} x={g.x} y={g.y} width={g.w} height={g.h} preserveAspectRatio="xMidYMid meet" />
          <rect x={g.x} y={g.y} width={g.w} height={g.h} fill="none" stroke={RENK.murekkep} strokeWidth={1.2} />
        </g>
      ))}
      {y.dalgalar.map((d) => {
        const n = Math.max(1, d.tepeler.length);
        const adim = d.w / n;
        const orta = d.y + d.h / 2;
        return (
          <g key={d.id} opacity={d.opak}>
            <rect x={d.x} y={d.y} width={d.w} height={d.h} rx={4} fill="#fbfcf9" stroke={RENK.murekkep} strokeWidth={1.2} />
            {d.tepeler.map((t, i) => {
              const yukseklik = Math.max(1.5, t * (d.h - 10));
              return <rect key={i} x={d.x + i * adim + adim * 0.2} y={orta - yukseklik / 2} width={adim * 0.6} height={yukseklik} rx={1} fill={RENK.gol} />;
            })}
          </g>
        );
      })}
      {y.seritler.map((s) => {
        const adim = s.w / s.n;
        return (
          <g key={s.id} opacity={s.opak}>
            {Array.from({ length: s.n }, (_, i) => (
              <rect key={i} x={s.x + i * adim + 0.5} y={s.y} width={Math.max(1, adim - 1)} height={s.h} fill={i === s.vurgu ? RENK.rota : RENK.toprak[1]} />
            ))}
          </g>
        );
      })}
      {y.oranlar.map((o) => {
        const yazi = oranYazisi(o, dil);
        const uzunluk = o.w - degerYeri(yazi);
        const cy = o.y + ORAN.yazi + ORAN.aralik;
        return (
          <g key={o.id} opacity={o.opak}>
            <text x={o.x} y={o.y + ORAN.yazi - 2} className={o.vurgu ? 'sahne-etiketi secili' : 'sahne-etiketi'}>
              {o.metin}
            </text>
            <rect x={o.x} y={cy} width={uzunluk} height={ORAN.boy} fill="none" stroke={RENK.murekkep} strokeOpacity={0.25} />
            <rect x={o.x} y={cy} width={uzunluk * o.deger} height={ORAN.boy} fill={o.vurgu ? RENK.rota : RENK.toprak[3]} />
            <text x={o.x + uzunluk + 6} y={cy + 10} className="bant-kimlik">
              {yazi}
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
