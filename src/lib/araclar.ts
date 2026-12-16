import { katla, sonSayi, type Dil } from './prompt.ts';

// Yapay zeka araçları ünitesinin arama ve puanlama fonksiyonları: scripts/araclar_puanla.py'nin eşi. Karar kaydı
// 011, bölüm 3 ve 7. İki eş aynı durumlarda aynı sonucu verir; tests/araclar-puanlama.test.ts bunu denetler.

const BM25_K1 = 1.2;
const BM25_B = 0.75;

// Arama için kelimeler: katlanmış metindeki harf ve rakam dizileri. Ek ayıklanmaz; faturayı ile fatura iki ayrı
// kelimedir ve kelime aramasının zayıf yanı budur.
export const kelimeler = (metin: string): string[] => katla(metin).match(/[a-z0-9]+/g) ?? [];

export type Sira = [string, number][];

// BM25 puanıyla sıralı [kimlik, puan]. Eşit puanda belgelerin kendi sırası korunur; Array.sort kararlıdır.
export function bm25Sirala(belgeler: readonly (readonly [string, string])[], soru: string): Sira {
  const parcali = belgeler.map(([k, m]) => [k, kelimeler(m)] as const);
  const n = parcali.length;
  const ortalama = n ? parcali.reduce((t, [, p]) => t + p.length, 0) / n : 0;
  const df = new Map<string, number>();
  for (const [, p] of parcali) for (const w of new Set(p)) df.set(w, (df.get(w) ?? 0) + 1);
  const sorgu = kelimeler(soru);
  const sonuc: Sira = parcali.map(([k, p]) => {
    const say = new Map<string, number>();
    for (const w of p) say.set(w, (say.get(w) ?? 0) + 1);
    let puan = 0;
    for (const w of sorgu) {
      const tf = say.get(w) ?? 0;
      if (!tf) continue;
      const d = df.get(w)!;
      const idf = Math.log(1 + (n - d + 0.5) / (d + 0.5));
      puan += (idf * tf * (BM25_K1 + 1)) / (tf + BM25_K1 * (1 - BM25_B + (BM25_B * p.length) / ortalama));
    }
    return [k, puan];
  });
  return sonuc.sort((a, b) => b[1] - a[1]);
}

export function kosinus(a: readonly number[], b: readonly number[]): number {
  // Python eşi farklı uzunluktaki vektörlerde zip(strict=True) ile hata verir; burada da sessizce NaN dönmez.
  if (a.length !== b.length) throw new Error(`vektör uzunlukları farklı: ${a.length}, ${b.length}`);
  let ab = 0;
  let aa = 0;
  let bb = 0;
  a.forEach((x, i) => {
    ab += x * b[i]!;
  });
  for (const x of a) aa += x * x;
  for (const y of b) bb += y * y;
  const na = Math.sqrt(aa);
  const nb = Math.sqrt(bb);
  return na && nb ? ab / (na * nb) : 0;
}

export const gommeSirala = (vektorler: readonly (readonly [string, readonly number[]])[], soru: readonly number[]): Sira =>
  vektorler.map(([k, v]): [string, number] => [k, kosinus(v, soru)]).sort((a, b) => b[1] - a[1]);

// Kelime hata oranı: cevabı referansa çeviren en az ekleme, silme ve değiştirme sayısının referanstaki kelime
// sayısına oranı. Kelimeler katlanır, noktalama atılır.
export function kelimeHataOrani(referans: string, cevap: string): number {
  const r = kelimeler(referans);
  const c = kelimeler(cevap);
  let onceki = Array.from({ length: c.length + 1 }, (_, j) => j);
  r.forEach((rk, i) => {
    const simdiki = [i + 1];
    c.forEach((ck, j) => simdiki.push(Math.min(onceki[j + 1]! + 1, simdiki[j]! + 1, onceki[j]! + (rk !== ck ? 1 : 0))));
    onceki = simdiki;
  });
  return r.length ? onceki.at(-1)! / r.length : Number(c.length > 0);
}

// Her grubun en az bir seçeneği katlanmış metinde geçiyor mu. Seçenekler görev setinde katlanmış yazılır.
export function gruplarUyar(metin: string, gruplar: readonly (readonly string[])[]): boolean {
  const k = katla(metin);
  return gruplar.every((g) => g.some((s) => k.includes(s)));
}

// Kodla maskeleme: e-posta ve telefon. Ad ve adres düzenli ifadeyle tanınmaz. Türkiye'de telefon on rakamdır;
// ABD'deki kısa yazım yedi rakamdır ve o eşik dokuz rakamlı sipariş numarasını da telefon sanar.
const EPOSTA = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const TELEFON_ADAYI = /\+?[0-9](?:[0-9 .-]*[0-9])?/g;
const TELEFON_RAKAM: Readonly<Record<Dil, number>> = { tr: 10, en: 7 };
export const MASKE: Readonly<Record<Dil, { eposta: string; telefon: string }>> = {
  tr: { eposta: '[EPOSTA]', telefon: '[TELEFON]' },
  en: { eposta: '[EMAIL]', telefon: '[PHONE]' },
};

export function maskeleKod(metin: string, dil: Dil): string {
  const e = MASKE[dil];
  return metin
    .replace(EPOSTA, e.eposta)
    .replace(TELEFON_ADAYI, (m) => ((m.match(/[0-9]/g)?.length ?? 0) >= TELEFON_RAKAM[dil] ? e.telefon : m));
}

export interface KisiselParca {
  readonly tur: string;
  readonly metin: string;
}

// Kişisel parçaların kaçı cevapta artık geçmiyor, sipariş numaraları korunmuş mu.
export function gizlilikPuani(cevap: string, parcalar: readonly KisiselParca[]): { gizlenen: number; tam: boolean; siparis: boolean } {
  const k = katla(cevap);
  const kisisel = parcalar.filter((p) => p.tur !== 'siparis');
  const gizlenen = kisisel.filter((p) => !k.includes(katla(p.metin))).length;
  return {
    gizlenen: kisisel.length ? gizlenen / kisisel.length : 1,
    tam: gizlenen === kisisel.length,
    siparis: parcalar.filter((p) => p.tur === 'siparis').every((p) => k.includes(katla(p.metin))),
  };
}

// Alıntı satırı katlanmış metinde aranır; alıntının kendisi özgün satırdan, ilk iki noktadan sonra alınır.
const ALINTI_SATIRI = /^[^a-z0-9:]*(?:alinti|quote)[^a-z0-9:]*:/;
const KENAR = /^["'“”‘’«»* \t\r\u00a0]+|["'“”‘’«»* \t\r\u00a0]+$/g;

export function alintiDenetimi(cevap: string, kaynak: string): { var: boolean; gercek: boolean } {
  for (const satir of cevap.split('\n')) {
    if (ALINTI_SATIRI.test(katla(satir))) {
      const alinti = satir.slice(satir.indexOf(':') + 1).replace(KENAR, '');
      return { var: true, gercek: alinti !== '' && katla(kaynak).includes(katla(alinti)) };
    }
  }
  return { var: false, gercek: false };
}

// Argüman karşılaştırması: Python eşindeki == ile aynı. Mantıksal değer yalnızca kendisine eşittir, sayılar
// değerce, metinler katlanarak karşılaştırılır; liste ve sözlükler öğe öğe.
function degerEsit(a: unknown, b: unknown): boolean {
  if (typeof a === 'boolean' || typeof b === 'boolean') return a === b;
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  if (typeof a === 'string' && typeof b === 'string') return katla(a) === katla(b);
  return derinEsit(a, b);
}

function derinEsit(a: unknown, b: unknown): boolean {
  if (typeof a === 'boolean' || typeof b === 'boolean') return a === b;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => derinEsit(x, (b as unknown[])[i]));
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && derinEsit((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

export function argumanEsit(yazilan: string, beklenen: Readonly<Record<string, unknown>>): boolean {
  let a: unknown;
  try {
    a = JSON.parse(yazilan || '{}');
  } catch {
    return false;
  }
  if (a === null || typeof a !== 'object' || Array.isArray(a)) return false;
  const o = a as Record<string, unknown>;
  const ka = Object.keys(o);
  const kb = Object.keys(beklenen);
  return ka.length === kb.length && kb.every((k) => Object.hasOwn(o, k)) && kb.every((k) => degerEsit(o[k], beklenen[k]));
}

export { sonSayi };
