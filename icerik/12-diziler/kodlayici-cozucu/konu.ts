import type { StatePatch, Step, Value } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { sabitSayi } from '@/lib/bicim.ts';
import { BITIS, DILLER, enOlasi, kimlikler, ORNEKLER, SOZLUK, type Dil } from '@/lib/dizi.ts';
import { cevir, cozAdim, kodla, type Agirlik } from '@/lib/yinelemeli.ts';
import { vektorYazisi } from '@/components/sahneler/AgSahnesi.tsx';
import AGIRLIK from '@/lib/dizi-ceviri-dikkatsiz.json';
import CEVIRI from '@/lib/dizi-ceviri.json';

// Kodlayıcı ve çözücü: dikkatsiz çeviri modeli. Kodlayıcı GRU'su Türkçe cümleyi kelime kelime okur; son gizli durumu
// 32 sayılık bağlam vektörüdür. Çözücü GRU'su bu vektörle başlar, ilk girdisi İngilizce noktadır ve her adımda en
// olası kelimeyi yazar. Hesabın tamamı src/lib/yinelemeli.ts'teki kodla, cozAdim ve cevir'dir.
// Cümleler kısadan uzuna sıralı. Örnek cümlelerde ölçülen: 4 ve 6 tokenlık iki cümlenin ve 5 tokenlık birinin
// çevirisi tam doğru; 5 ve 6 tokenlık birer cümlede nesne yanlış; 9, 10 ve 11 tokenlık üç cümlede ikinci yan cümle
// bozuluyor. Varsayılan 9 tokenlık cümle ve 8. adım: çözücü ikinci yan cümlenin öznesini bilmiyor, en olası üç
// adayın olasılığı yüzde 16, 13 ve 10; doğrusu children listede yok.

// Yamalar burada parça parça kurulur; çizelge onları salt okunur StatePatch olarak alır.
type Yama = Record<string, Record<string, Value> | null>;

const A: Agirlik = AGIRLIK;
const H = CEVIRI.gizli;
const NOKTA = SOZLUK.en.indexOf(BITIS);
// ORNEKLER'in sırası Türkçe token sayısına göre: 4, 5, 5, 6, 6, 9, 10, 11.
export const SIRA = [0, 1, 5, 2, 6, 3, 7, 4] as const;
const VARSAYILAN = { cumle: 5, adim: 8 } as const;
// Uzunluğa göre tam doğru çeviri oranı: deneme kümesinin 2000 cümlesi, açgözlü çeviri.
export const DOGRULUK = Object.entries(CEVIRI.dikkatsiz.dogruluk)
  .map(([n, [dogru = 0, adet = 1]]) => ({ n: Number(n), oran: dogru / adet, adet }))
  .sort((a, b) => a.n - b.n);
export const PARAMETRE = Object.values(A).reduce((t, v) => t + v.length, 0);

// İngilizce sayfada Türkçe kelimenin altında yazan kısa karşılık. Kelime listesi scripts/dizi_derlem.py'den.
export const KARSILIK: Readonly<Record<string, string>> = {
  ve: 'and', yaşlı: 'old', çocuk: 'child', öğretmen: 'teacher', küçük: 'small', büyük: 'big', su: 'water', çocuklar: 'children',
  dün: 'yesterday', gün: 'day', her: 'every', öğretmenler: 'teachers', şimdi: 'now', kuş: 'bird', köpek: 'dog', sıcak: 'warm',
  kedi: 'cat', inek: 'cow', suyu: 'water', mektup: 'letter', top: 'ball', ekmek: 'bread', yiyor: 'eating', içer: 'drinks',
  izler: 'watches', içiyor: 'drinking', taze: 'fresh', izliyor: 'watching', izledi: 'watched', yer: 'eats', yedi: 'ate',
  içti: 'drank', mektubu: 'letter', topu: 'ball', et: 'meat', inekler: 'cows', kuşlar: 'birds', köpekler: 'dogs',
  kediler: 'cats', uzun: 'long', ekmeği: 'bread', süt: 'milk', elma: 'apple', izlediler: 'watched', eti: 'meat',
  içtiler: 'drank', yediler: 'ate', içerler: 'drink', izliyorlar: 'watching', içiyorlar: 'drinking', yiyorlar: 'eating',
  yerler: 'eat', izlerler: 'watch', kitap: 'book', köpeği: 'dog', sütü: 'milk', çocuğu: 'child', ineği: 'cow', kediyi: 'cat',
  öğretmeni: 'teacher', kuşu: 'bird', elmayı: 'apple', kırmızı: 'red', atar: 'throws', yazar: 'writes', yazdı: 'wrote',
  atıyor: 'throwing', okudu: 'read', okur: 'reads', attı: 'threw', yazıyor: 'writing', okuyor: 'reading', kitabı: 'book',
  ot: 'grass', çocukları: 'children', öğretmenleri: 'teachers', köpekleri: 'dogs', kedileri: 'cats', okuyorlar: 'reading',
  okurlar: 'read', inekleri: 'cows', attılar: 'threw', kuşları: 'birds', okudular: 'read', yazdılar: 'wrote', atarlar: 'throw',
  yazarlar: 'write', yazıyorlar: 'writing', atıyorlar: 'throwing', otu: 'grass',
};

// Sahne: 560 × 336. Yazı 15 piksel italik, karakter başına 0,6 em: 9 piksel. Kelimeler soldan sağa akar, satır
// dolunca alta geçer; her bölge en çok iki satırdır.
const KARAKTER = 9;
const SOL = 14;
const SAG = 546;
const BOSLUK = 12;
// Türkçe girdi: kelime ve İngilizce sayfada altında karşılığı.
const A_SATIR = [
  { k: 34, g: 52 },
  { k: 76, g: 94 },
] as const;
// Kodlayıcı, bağlam vektörü ve çözücü tek sırada.
const BORU = { y: 104, h: 32, vy: 115, hucre: 9 } as const;
const VEKTOR_X = 152;
// Çözücünün çıktısı: kelime ve altında seçilen kelimenin olasılığı, yüzde.
const C_SATIR = [
  { k: 176, p: 194 },
  { k: 218, p: 236 },
] as const;
// Alt bölge: doğru çeviri ya da adımın ayrıntısı, en altta açıklama.
const D_SATIR = [266, 288] as const;
const ALT_Y = 318;
// Doğru çeviri satırının başındaki ad için iki dilde aynı genişlik: reference, 9 karakter.
const AD_GEN = 9 * KARAKTER;

const yaziGen = (s: string) => Math.max(1, s.length) * KARAKTER;
const sinirla = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function akis(genislikler: readonly number[]): { x: number; satir: number; w: number }[] {
  let x = SOL;
  let satir = 0;
  return genislikler.map((w) => {
    if (x + w > SAG && x > SOL) {
      satir++;
      x = SOL;
    }
    const yer = { x: x + w / 2, satir, w };
    x += w + BOSLUK;
    return yer;
  });
}

// En uzun ortak alt dizi: çıktının doğru çeviriyle eşleşen kelimeleri. Eşleşmeyen çıktı kelimesi yanlış ya da
// fazla, eşleşmeyen doğru kelime eksiktir.
function eslesme(a: readonly number[], b: readonly number[]) {
  const T = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) T[i]![j] = a[i] === b[j] ? T[i + 1]![j + 1]! + 1 : Math.max(T[i + 1]![j]!, T[i]![j + 1]!);
  const aEs = new Array<boolean>(a.length).fill(false);
  const bEs = new Array<boolean>(b.length).fill(false);
  let [i, j] = [0, 0];
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      aEs[i++] = true;
      bEs[j++] = true;
    } else if (T[i + 1]![j]! >= T[i]![j + 1]!) i++;
    else j++;
  }
  return { aEs, bEs, ortak: T[0]![0]! };
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const cumle = sinirla(Math.round(g['cumle'] ?? VARSAYILAN.cumle), 0, SIRA.length - 1);
  const o = ORNEKLER[SIRA[cumle]!]!;
  const ids = kimlikler('tr', o.tr);
  const ref = kimlikler('en', o.en);
  const kod = kodla(A, ids, H).map((d) => d.h);
  const adimlar = cevir(A, false, ids, NOKTA, H);
  const cikti = adimlar.map((a) => a.cikti);
  const adim = sinirla(Math.round(g['adim'] ?? VARSAYILAN.adim), 1, adimlar.length);
  // Öğretmen zorlaması: çözücünün girdisi her adımda doğru önceki kelimedir. Eğitimde böyle yapıldı; burada her
  // adımda en olası kelimenin doğru kelime olup olmadığı sayılır.
  const tf: number[] = [];
  let s = kod[kod.length - 1]!;
  let y = NOKTA;
  for (const r of ref) {
    const c = cozAdim(A, false, y, s, kod, H);
    tf.push(enOlasi(c.p));
    s = c.s;
    y = r;
  }
  const tfDogru = tf.filter((t, i) => t === ref[i]).length;
  const es = eslesme(cikti, ref);
  const uzunlukOrani = DOGRULUK.find((d) => d.n === o.tr.length)?.oran ?? 0;
  return { cumle, o, ids, ref, kod, adimlar, cikti, adim, tf, tfDogru, es, dogru: es.ortak === ref.length && cikti.length === ref.length, uzunlukOrani };
}

type Hesap = ReturnType<typeof hesapla>;
const EN = SOZLUK.en;

// --- Bölgeler ---

// Türkçe girdi. Türkçe sayfada yalnızca kelime; İngilizce sayfada altında karşılığı, sütun ikisinin genişi kadar.
function turkceYerleri(h: Hesap, dil: Dil) {
  return akis(h.o.tr.map((k) => yaziGen(dil === 'tr' ? k : k.length >= (KARSILIK[k] ?? '').length ? k : (KARSILIK[k] ?? ''))));
}

function turkce(h: Hesap): StatePatch {
  const yama: Yama = {};
  for (const dil of DILLER) {
    turkceYerleri(h, dil).forEach((p, j) => {
      const k = h.o.tr[j]!;
      yama[`yazi-a-${dil}-${j}`] = { dil, x: p.x, y: A_SATIR[p.satir]!.k, metin: k };
      if (dil === 'en' && KARSILIK[k]) yama[`yazi-g-${j}`] = { dil, x: p.x, y: A_SATIR[p.satir]!.g, metin: KARSILIK[k] };
    });
  }
  return yama;
}

// Kelimenin arkasındaki kutu; İngilizce sayfada karşılığı da kapsar.
function turkceKutu(h: Hesap, j: number, ozellik: Record<string, number | string>): StatePatch {
  const yama: Yama = {};
  for (const dil of DILLER) {
    const p = turkceYerleri(h, dil)[j]!;
    const y = A_SATIR[p.satir]!.k;
    yama[`blok-a-${dil}-${j}`] = { dil, x: p.x - p.w / 2 - 4, y: y - 17, w: p.w + 8, h: dil === 'tr' ? 23 : 41, ...ozellik };
  }
  return yama;
}

function turkceSil(h: Hesap): StatePatch {
  const yama: Yama = {};
  h.o.tr.forEach((_, j) => {
    for (const dil of DILLER) {
      yama[`yazi-a-${dil}-${j}`] = null;
      yama[`blok-a-${dil}-${j}`] = null;
    }
    yama[`yazi-g-${j}`] = null;
  });
  return yama;
}

// Çözücünün çıktısı: kelime ve altında seçilen kelimenin olasılığı, yüzde, tam sayı.
const ciktiYerleri = (h: Hesap) => akis(h.adimlar.map((a) => Math.max(yaziGen(EN[a.cikti]!), yaziGen(String(Math.round(100 * a.p[a.cikti]!))))));

function cikti(h: Hesap): StatePatch {
  const yama: Yama = {};
  ciktiYerleri(h).forEach((p, k) => {
    const a = h.adimlar[k]!;
    yama[`yazi-c-${k}`] = { x: p.x, y: C_SATIR[p.satir]!.k, metin: EN[a.cikti]! };
    yama[`yazi-p-${k}`] = { x: p.x, y: C_SATIR[p.satir]!.p, metin: String(Math.round(100 * a.p[a.cikti]!)) };
  });
  return yama;
}

function ciktiKutu(h: Hesap, k: number, ozellik: Record<string, number | string>): StatePatch {
  const p = ciktiYerleri(h)[k]!;
  return { [`blok-c-${k}`]: { x: p.x - p.w / 2 - 4, y: C_SATIR[p.satir]!.k - 17, w: p.w + 8, h: 41, ...ozellik } };
}

function ciktiKutuSil(h: Hesap): StatePatch {
  return Object.fromEntries(h.adimlar.map((_, k) => [`blok-c-${k}`, null]));
}

function ciktiSil(h: Hesap): StatePatch {
  const yama: Yama = { ...ciktiKutuSil(h) };
  h.adimlar.forEach((_, k) => {
    yama[`yazi-c-${k}`] = null;
    yama[`yazi-p-${k}`] = null;
  });
  return yama;
}

// Doğru çeviri satırı: başta adı, sonra kelimeleri.
const dogruYerleri = (h: Hesap) => akis([AD_GEN, ...h.ref.map((r) => yaziGen(EN[r]!))]);

function dogruSatiri(h: Hesap): StatePatch {
  const yer = dogruYerleri(h);
  const yama: Yama = { 'yazi-r-ad': { x: yer[0]!.x, y: D_SATIR[yer[0]!.satir]!, etiket: 'dogrusu' } };
  h.ref.forEach((r, k) => {
    const p = yer[k + 1]!;
    yama[`yazi-r-${k}`] = { x: p.x, y: D_SATIR[p.satir]!, metin: EN[r]! };
  });
  return yama;
}

function dogruKutulari(h: Hesap, isaretli: readonly boolean[], renk: string): StatePatch {
  const yer = dogruYerleri(h);
  return Object.fromEntries(
    h.ref.map((_, k) => {
      const p = yer[k + 1]!;
      return [`blok-r-${k}`, isaretli[k] ? { x: p.x - p.w / 2 - 4, y: D_SATIR[p.satir]! - 17, w: p.w + 8, h: 23, renk, kesik: 0 } : null];
    }),
  );
}

function dogruSil(h: Hesap): StatePatch {
  const yama: Yama = { 'yazi-r-ad': null };
  h.ref.forEach((_, k) => {
    yama[`yazi-r-${k}`] = null;
    yama[`blok-r-${k}`] = null;
  });
  return yama;
}

const alt = (etiket: string | null): StatePatch => ({ 'yazi-alt': etiket ? { x: 280, y: ALT_Y, etiket } : null });

const vektor = (v: readonly number[], ad: string, vurgu = 0): StatePatch => ({
  'vektor-h': { x: VEKTOR_X, y: BORU.vy, v: vektorYazisi(v), hucre: BORU.hucre, olcek: 1, ad, yer: 'alt', vurgu },
});

// Uzunluğa göre doğruluk çubukları: 10 uzunluk, en çok yüzde 100 için 180 piksel.
const CUBUK = { x: 64, ara: 48, w: 30, taban: 270, boy: 180 } as const;

function cubuklar(h: Hesap): StatePatch {
  const yama: Yama = {
    'yazi-baslik': { x: 280, y: 30, etiket: 'uzunlukBaslik' },
    'yazi-eksen': { x: 280, y: 314, etiket: 'eksen' },
  };
  DOGRULUK.forEach((d, k) => {
    const x = CUBUK.x + k * CUBUK.ara;
    const boy = Math.max(2, CUBUK.boy * d.oran);
    yama[`blok-cubuk-${k}`] = { x: x - CUBUK.w / 2, y: CUBUK.taban - boy, w: CUBUK.w, h: boy, renk: 'toprak', vurgu: d.n === h.o.tr.length ? 1 : 0 };
    yama[`yazi-cd-${k}`] = { x, y: CUBUK.taban - boy - 6, metin: String(Math.round(100 * d.oran)) };
    yama[`yazi-cn-${k}`] = { x, y: CUBUK.taban + 20, metin: String(d.n) };
  });
  return yama;
}

// Kodlayıcı ve çözücü kutuları, aralarındaki oklar.
const BORU_YAMASI: StatePatch = {
  'blok-kod': { x: SOL, y: BORU.y, w: 112, h: BORU.h, etiket: 'kodlayici', renk: 'pirinc' },
  'blok-coz': { x: 448, y: BORU.y, w: SAG - 448, h: BORU.h, etiket: 'cozucu', renk: 'gol' },
};
const okKod: StatePatch = { 'ok-kod': { x1: SOL + 114, y1: BORU.y + 16, x2: VEKTOR_X - 4, y2: BORU.y + 16 } };
const okCoz: StatePatch = {
  'ok-coz': { x1: VEKTOR_X + 32 * BORU.hucre + 2, y1: BORU.y + 16, x2: 446, y2: BORU.y + 16 },
  'ok-cikti': { x1: 497, y1: BORU.y + BORU.h + 2, x2: 497, y2: C_SATIR[0].k - 18 },
};

const yuzdeYazisi = (v: number, dil: Dil) => sabitSayi(v, 2, dil);

// Seçilen adımın ayrıntısı: girdi ve çıktı, en olası üç aday.
function adimSatirlari(h: Hesap): StatePatch {
  const a = h.adimlar[h.adim - 1]!;
  const ilk3 = a.p
    .map((p, i) => ({ p, i }))
    .sort((x, y) => y.p - x.p || x.i - y.i)
    .slice(0, 3);
  const aday = (dil: Dil) => ilk3.map((c) => `${EN[c.i]} ${yuzdeYazisi(c.p, dil)}`).join(' · ');
  const girdi = a.girdi === NOKTA ? { tr: 'nokta', en: 'the full stop' } : { tr: EN[a.girdi]!, en: EN[a.girdi]! };
  return {
    'yazi-d1': { x: 280, y: D_SATIR[0], metinTr: `${h.adim}. adım: girdi ${girdi.tr}, çıktı ${EN[a.cikti]}`, metinEn: `step ${h.adim}: input ${girdi.en}, output ${EN[a.cikti]}` },
    'yazi-d2': { x: 280, y: D_SATIR[1], metinTr: `ilk üç aday: ${aday('tr')}`, metinEn: `top three: ${aday('en')}` },
  };
}

function adimlar(h: Hesap): Step[] {
  const son = h.kod[h.kod.length - 1]!;
  const a = h.adimlar[h.adim - 1]!;
  const ciktiKutulari: StatePatch = {};
  h.es.aEs.forEach((e, k) => {
    if (!e) Object.assign(ciktiKutulari, ciktiKutu(h, k, { renk: 'rota' }));
  });
  const hepsiniSil: StatePatch = {
    ...turkceSil(h),
    ...ciktiSil(h),
    ...dogruSil(h),
    'blok-kod': null,
    'blok-coz': null,
    'vektor-h': null,
    'ok-kod': null,
    'ok-coz': null,
    'ok-cikti': null,
    'yazi-d1': null,
    'yazi-d2': null,
    ...alt(null),
  };
  return [
    { id: 'cumle', duration: 900, patch: { ...turkce(h), ...BORU_YAMASI, ...alt('cumle') } },
    {
      id: 'kodla',
      duration: 1100,
      patch: { 'blok-kod': { vurgu: 1 }, ...turkceKutu(h, 0, { renk: 'pirinc', vurgu: 1 }), ...okKod, ...vektor(h.kod[0]!, 'vIlk'), ...alt('kodla') },
    },
    {
      id: 'baglam',
      duration: 1100,
      patch: { 'blok-kod': { vurgu: 0 }, 'blok-a-tr-0': null, 'blok-a-en-0': null, ...vektor(son, 'vBaglam', 1), ...alt('baglam') },
    },
    { id: 'coz', duration: 1200, patch: { 'blok-coz': { vurgu: 1 }, ...okCoz, ...vektor(son, 'vBaglam'), ...cikti(h), ...alt('coz') } },
    {
      id: 'adim',
      duration: 1200,
      patch: {
        'blok-coz': { vurgu: 0 },
        ...ciktiKutu(h, h.adim - 1, { renk: 'gol', vurgu: 1 }),
        ...(h.adim > 1 ? ciktiKutu(h, h.adim - 2, { renk: 'pirinc', kesik: 1 }) : {}),
        ...vektor(a.s, 'vDurum'),
        ...adimSatirlari(h),
        ...alt('adim'),
      },
    },
    {
      id: h.tfDogru === h.ref.length ? 'ogretmen-tam' : 'ogretmen',
      duration: 1200,
      patch: {
        ...ciktiKutuSil(h),
        'yazi-d1': null,
        'yazi-d2': null,
        ...vektor(son, 'vBaglam'),
        ...dogruSatiri(h),
        ...dogruKutulari(
          h,
          h.tf.map((t, i) => t !== h.ref[i]),
          'rota',
        ),
        ...alt(h.tfDogru === h.ref.length ? 'ogretmenTam' : 'ogretmen'),
      },
    },
    {
      id: h.dogru ? 'dogru' : 'yanlis',
      duration: 1200,
      patch: {
        ...dogruKutulari(
          h,
          h.es.bEs.map((e) => !e),
          'gol',
        ),
        ...ciktiKutulari,
        ...alt(h.dogru ? 'dogru' : 'yanlis'),
      },
    },
    { id: 'uzunluk', duration: 1200, patch: { ...hepsiniSil, ...cubuklar(h) } },
    { id: 'ozet', duration: 500, patch: { 'yazi-baslik': { etiket: 'ozet' } } },
  ];
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const a = h.adimlar[h.adim - 1]!;
  const yuzde = (n: number) => Math.round(100 * (DOGRULUK.find((d) => d.n === n)?.oran ?? 0));
  const deger = {
    cumle: h.cumle,
    adim: h.adim,
    gizli: H,
    trUzunluk: h.o.tr.length,
    enUzunluk: h.ref.length,
    parametre: PARAMETRE,
  };
  const hesap = {
    ciktiUzunluk: h.cikti.length,
    pAdim: a.p[a.cikti]!,
    tfDogru: h.tfDogru,
    tfYanlis: h.ref.length - h.tfDogru,
    yanlis: h.cikti.length - h.es.ortak,
    eksik: h.ref.length - h.es.ortak,
    dSecili: Math.round(100 * h.uzunlukOrani),
    d4: yuzde(4),
    d5: yuzde(5),
    d6: yuzde(6),
    d7: yuzde(7),
    d8: yuzde(8),
    d9: yuzde(9),
    denemeAdet: DOGRULUK.reduce((t, d) => t + d.adet, 0),
  };
  return { timeline: { initial: { deger, hesap }, steps: adimlar(h) } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'kodlayici-cozucu',
  sira: 7,
  sahne: { tur: 'ag' },
  onKosul: ['diziler/lstm-gru'],
  ilgili: ['diziler/dikkat', 'diziler/rnn'],
  girdiler: [
    { id: 'cumle', min: 0, max: SIRA.length - 1, adim: 1, varsayilan: VARSAYILAN.cumle },
    { id: 'adim', min: 1, max: 16, adim: 1, varsayilan: VARSAYILAN.adim },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      const a = h.adimlar[h.adim - 1]!;
      return [...h.cikti, a.p[a.cikti]!, h.tfDogru];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'A = {k: np.array(v)',
        '     for k, v in AGIRLIK.items()}',
        'H = 32',
        'def M(k, n):',
        '    return A[k].reshape(-1, n)',
        'def sg(x): return 1 / (1 + np.exp(-x))',
        '',
        'def gru(x, h, o, e):',
        '    W = M(o + "weight_ih" + e, len(x))',
        '    U = M(o + "weight_hh" + e, H)',
        '    a = W @ x + A[o + "bias_ih" + e]',
        '    b = U @ h + A[o + "bias_hh" + e]',
        '    r = sg(a[:H] + b[:H])',
        '    z = sg(a[H:2*H] + b[H:2*H])',
        '    n = np.tanh(a[2*H:] + r * b[2*H:])',
        '    return (1 - z) * n + z * h',
        '',
        'cumle = CUMLELER[{cumle:t}]',
        'E = M("kod.gomme.weight", 16)',
        'h = np.zeros(H)',
        'for w in cumle:',
        '    x = E[TR.index(w)]',
        '    h = gru(x, h, "kod.gru.", "_l0")',
        '',
        'D = M("coz.gomme.weight", 16)',
        'O = M("coz.cikis.weight", H)',
        'b = A["coz.cikis.bias"]',
        's, y, cikti = h, EN.index("."), []',
        'for t in range(30):',
        '    s = gru(D[y], s, "coz.gru.", "")',
        '    z = O @ s + b',
        '    p = np.exp(z - z.max())',
        '    p /= p.sum()',
        '    y = int(p.argmax())',
        '    cikti.append(EN[y])',
        '    if EN[y] == ".":',
        '        break',
        'print(" ".join(cikti))',
      ],
      isaret: {
        cumle: [20],
        kodla: [10, 11, 12, 13, 14, 15, 16, 17, 18, 23, 24, 25],
        baglam: [25, 30],
        coz: [31, 32, 33, 34, 35, 36, 37, 38, 39],
        adim: [32, 33, 34, 35, 36],
        ogretmen: [36],
        'ogretmen-tam': [36],
        dogru: [40],
        yanlis: [40],
        uzunluk: [30],
        ozet: [30],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'm = nn.Module()',
        'm.kod = nn.Module()',
        'm.kod.gomme = nn.Embedding(91, 16)',
        'm.kod.gru = nn.GRU(16, 32,',
        '                   batch_first=True)',
        'm.coz = nn.Module()',
        'm.coz.gomme = nn.Embedding(62, 16)',
        'm.coz.gru = nn.GRUCell(16, 32)',
        'm.coz.cikis = nn.Linear(32, 62)',
        'sd = m.state_dict()',
        'm.load_state_dict({k: torch.tensor(',
        '    AGIRLIK[k]).view_as(sd[k])',
        '    for k in sd})',
        '',
        'TR_ID = [TR.index(w) for w in',
        '         CUMLELER[{cumle:t}]]',
        'x = torch.tensor([TR_ID])',
        'k, c = m.kod, m.coz',
        'with torch.no_grad():',
        '    _, h = k.gru(k.gomme(x))',
        '    s = h[0]',
        '    y = torch.tensor([EN.index(".")])',
        '    cikti = []',
        '    for t in range(30):',
        '        s = c.gru(c.gomme(y), s)',
        '        p = c.cikis(s).softmax(-1)',
        '        y = p.argmax(-1)',
        '        cikti.append(EN[int(y)])',
        '        if cikti[-1] == ".":',
        '            break',
        'print(" ".join(cikti))',
        '',
        '# Eğitimde öğretmen zorlaması:',
        '# girdi doğru önceki kelimedir,',
        '# y = hedef[:, t] ve kayıp',
        '# F.cross_entropy(c.cikis(s), y).',
      ],
      isaret: {
        cumle: [19, 20],
        kodla: [6, 7, 8, 9, 24],
        baglam: [24, 25],
        coz: [28, 29, 30, 31, 32],
        adim: [29, 30, 31],
        ogretmen: [37, 38, 39, 40],
        'ogretmen-tam': [37, 38, 39, 40],
        dogru: [35],
        yanlis: [35],
        uzunluk: [35],
        ozet: [10, 11, 12, 13],
      },
    },
  },
});
