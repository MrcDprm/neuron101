import type { StatePatch } from '@root101/cekirdek';
import { VADI_BASLANGIC, vadiGradyani, vadiKaybi } from './vadi.ts';
import { alanaSigdir } from './yuzey.ts';

// Kayıp vadisinde inen yöntemler: gradyan inişi, momentum, RMSProp ve Adam. Hepsi aynı imzayla çalışır: başlangıç
// noktasından adım adım iner ve her adımın kaydını verir. Formüller PyTorch'un SGD, RMSprop ve Adam sınıflarıyla
// aynıdır, defterler bunu sayı sayı denetler.

export interface Nokta {
  readonly x: number;
  readonly y: number;
}

// Yöntemin hafızası: momentumda hız v, RMSProp'ta gradyan karelerinin ortalaması s, Adam'da m ve v.
export type Hafiza = Readonly<Record<string, Nokta>>;

export interface InisAdimi {
  // Kaçıncı adım, 1'den başlar.
  readonly t: number;
  // Bu adımın öğrenme oranı; plan varsa adım adım değişir.
  readonly oran: number;
  // Adımda kullanılan gradyan; gürültü varsa gürültü dahil.
  readonly gradyan: Nokta;
  // Konumdaki değişim ve adımdan sonraki konum ve kayıp.
  readonly adim: Nokta;
  readonly konum: Nokta;
  readonly kayip: number;
  // Adımdan sonraki hafıza.
  readonly hafiza: Hafiza;
}

export interface Iz {
  readonly baslangic: Nokta;
  readonly kayip0: number;
  readonly adimlar: readonly InisAdimi[];
}

export type YontemAdi = 'gd' | 'momentum' | 'rmsprop' | 'adam';
export const YONTEMLER: readonly YontemAdi[] = ['gd', 'momentum', 'rmsprop', 'adam'];

// RMSProp'ta ρ PyTorch'ta alpha adıyla geçer; varsayılanı 0,99, burada 0,9: 40 adımlık bir inişte eski
// gradyanların etkisi daha çabuk silinsin. Adam'ın değerleri PyTorch'un varsayılanları.
export const RMSPROP = { rho: 0.9, eps: 1e-8 } as const;
export const ADAM = { beta1: 0.9, beta2: 0.999, eps: 1e-8 } as const;

export interface InisAyari {
  // Sabit öğrenme oranı ya da t. adımın oranını veren plan; t 0'dan başlar, PyTorch'taki zamanlayıcılar gibi.
  readonly oran: number | ((t: number) => number);
  readonly adimSayisi: number;
  // Momentumun β'sı; yalnızca momentumda kullanılır.
  readonly beta?: number;
  // t. adımın gradyanına eklenen gürültü, mini-batch'in gürültüsünü taklit eder; t 0'dan başlar.
  readonly gurultu?: (t: number) => Nokta;
  readonly baslangic?: Nokta;
}

const SIFIR: Nokta = { x: 0, y: 0 };
const her = (a: Nokta, f: (v: number, eksen: 'x' | 'y') => number): Nokta => ({ x: f(a.x, 'x'), y: f(a.y, 'y') });

// Bir yöntemin tek adımı: gradyandan, adımın sırasından ve önceki hafızadan konumdaki değişimi ve yeni hafızayı
// hesaplar. t 1'den başlar; Adam'ın başlangıç düzeltmesi bunu kullanır.
type Kural = (g: Nokta, t: number, oran: number, h: Hafiza) => { adim: Nokta; hafiza: Hafiza };

function kural(ad: YontemAdi, beta: number): Kural {
  if (ad === 'gd') return (g, _t, oran) => ({ adim: her(g, (v) => -oran * v), hafiza: {} });
  if (ad === 'momentum') {
    // PyTorch'taki gibi: v = β v + g, w = w − oran · v.
    return (g, _t, oran, h) => {
      const v = her(g, (gi, e) => beta * (h['v'] ?? SIFIR)[e] + gi);
      return { adim: her(v, (vi) => -oran * vi), hafiza: { v } };
    };
  }
  if (ad === 'rmsprop') {
    // s = ρ s + (1 − ρ) g², w = w − oran · g / (√s + ε).
    return (g, _t, oran, h) => {
      const s = her(g, (gi, e) => RMSPROP.rho * (h['s'] ?? SIFIR)[e] + (1 - RMSPROP.rho) * gi * gi);
      return { adim: her(g, (gi, e) => (-oran * gi) / (Math.sqrt(s[e]) + RMSPROP.eps)), hafiza: { s } };
    };
  }
  // Adam: momentum ve RMSProp birlikte; m ve v sıfırdan başladığı için ilk adımlarda (1 − βᵗ) ile düzeltilir.
  return (g, t, oran, h) => {
    const m = her(g, (gi, e) => ADAM.beta1 * (h['m'] ?? SIFIR)[e] + (1 - ADAM.beta1) * gi);
    const v = her(g, (gi, e) => ADAM.beta2 * (h['v'] ?? SIFIR)[e] + (1 - ADAM.beta2) * gi * gi);
    const mh = her(m, (mi) => mi / (1 - ADAM.beta1 ** t));
    const vh = her(v, (vi) => vi / (1 - ADAM.beta2 ** t));
    return { adim: her(mh, (mi, e) => (-oran * mi) / (Math.sqrt(vh[e]) + ADAM.eps)), hafiza: { m, v, mh, vh } };
  };
}

export function inis(ad: YontemAdi, ayar: InisAyari): Iz {
  const baslangic = ayar.baslangic ?? VADI_BASLANGIC;
  const adimla = kural(ad, ayar.beta ?? 0);
  const oranOf = typeof ayar.oran === 'number' ? () => ayar.oran as number : ayar.oran;
  const adimlar: InisAdimi[] = [];
  let w = baslangic;
  let hafiza: Hafiza = {};
  for (let t = 1; t <= ayar.adimSayisi; t++) {
    const temiz = vadiGradyani(w.x, w.y);
    const n = ayar.gurultu?.(t - 1) ?? SIFIR;
    const gradyan = { x: temiz.x + n.x, y: temiz.y + n.y };
    const oran = oranOf(t - 1);
    const s = adimla(gradyan, t, oran, hafiza);
    w = { x: w.x + s.adim.x, y: w.y + s.adim.y };
    hafiza = s.hafiza;
    adimlar.push({ t, oran, gradyan, adim: s.adim, konum: w, kayip: vadiKaybi(w.x, w.y), hafiza });
  }
  return { baslangic, kayip0: vadiKaybi(baslangic.x, baslangic.y), adimlar };
}

// t. adımdan sonraki konum ve kayıp; t = 0 başlangıçtır.
export const konumOf = (iz: Iz, t: number): Nokta => (t <= 0 ? iz.baslangic : (iz.adimlar[t - 1]?.konum ?? iz.baslangic));
export const kayipOf = (iz: Iz, t: number): number => (t <= 0 ? iz.kayip0 : (iz.adimlar[t - 1]?.kayip ?? iz.kayip0));

// Son n adımın ortalama kaybı: gürültülü inişte tek bir adımın kaybı şansa bağlıdır, ortalama daha adildir.
export function sonOrtalama(iz: Iz, n: number): number {
  const son = iz.adimlar.slice(-n);
  return son.reduce((t, a) => t + a.kayip, 0) / Math.max(1, son.length);
}

// Iraksayan bir iz: son kayıp başlangıçtakinden büyük. Sahne izi haritanın kenarında tutar, konu uyarı verir.
export const iraksadiMi = (iz: Iz): boolean => !(kayipOf(iz, iz.adimlar.length) <= iz.kayip0);

// ---- Sahne yardımcıları ----

// Logaritmik kayıp grafiğinin tabanı: izlerdeki en küçük pozitif kaybın altındaki onun kuvveti. Sabit bir taban
// küçük kayıpları tabana yapıştırıp eğriyi düz gösterirdi. 1e-18'in altına inilmez ki eksen birkaç noktaya
// kurban edilmesin.
export const LOG_TABAN_SINIRI = 1e-18;
export function logTabani(izler: readonly Iz[]): number {
  const kayiplar = izler.flatMap((iz) => [iz.kayip0, ...iz.adimlar.map((a) => a.kayip)]).filter((k) => k > 0 && Number.isFinite(k));
  if (kayiplar.length === 0) return LOG_TABAN_SINIRI;
  return Math.max(LOG_TABAN_SINIRI, 10 ** Math.floor(Math.log10(Math.min(...kayiplar))));
}

// Haritada tutulan konum: ıraksayan iz harita dışına çıkar, nokta kenarda kalır.
export const haritada = (k: Nokta): Nokta => ({ x: alanaSigdir(k.x), y: alanaSigdir(k.y) });

export interface IzSusu {
  readonly renk: string;
  readonly opacity?: number;
}

// İzin [ilk, son) adımlarının çizgileri: iz-<onek>-<t>, t. adımdan t + 1. adıma. Konumlar haritaya sığdırılır; sahne
// de sığdırır, ama metindeki sayılar ham konumlardan gelir.
export function izCizgileri(iz: Iz, onek: string, ilk: number, son: number, sus: IzSusu): StatePatch {
  const patch: Record<string, Record<string, number | string>> = {};
  for (let t = ilk; t < son && t < iz.adimlar.length; t++) {
    const a = haritada(konumOf(iz, t));
    const b = haritada(konumOf(iz, t + 1));
    patch[`iz-${onek}-${t}`] = { x1: a.x, y1: a.y, x2: b.x, y2: b.y, renk: sus.renk, opacity: sus.opacity ?? 1 };
  }
  return patch;
}

// İzin [ilk, son] adımlarının kayıp grafiğindeki noktaları: nokta-<seri>-<t>.
export function kayipNoktalari(iz: Iz, seri: string, ilk: number, son: number, sus: IzSusu): StatePatch {
  const patch: Record<string, Record<string, number | string>> = {};
  for (let t = ilk; t <= son && t <= iz.adimlar.length; t++) {
    patch[`nokta-${seri}-${t}`] = { i: t, deger: kayipOf(iz, t), seri, renk: sus.renk, opacity: sus.opacity ?? 1 };
  }
  return patch;
}

// Çizilmiş bir izin ve grafiğinin bütün parçalarının saydamlığını değiştirir: öne çıkmayan yöntemler soluklaşır.
// Yalnızca iz bütünüyle çizildikten sonra çağrılır; yoksa çizilmemiş parçalar konumsuz varlık olarak doğardı.
// İzin öneki ile grafikteki serinin adı aynıdır.
export function soldur(iz: Iz, onek: string, opacity: number): StatePatch {
  const patch: Record<string, { opacity: number }> = {};
  for (let t = 0; t < iz.adimlar.length; t++) patch[`iz-${onek}-${t}`] = { opacity };
  for (let t = 0; t <= iz.adimlar.length; t++) patch[`nokta-${onek}-${t}`] = { opacity };
  return patch;
}
