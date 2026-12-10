import type { StatePatch, Step, Value } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { BITIS, DILLER, kimlikler, ORNEKLER, type Dil } from '@/lib/dizi.ts';
import { ileri, konumKodu, type BlokSonucu, type TransformerYapisi } from '@/lib/transformer.ts';
import { al, carp, type Agirlik } from '@/lib/yinelemeli.ts';
import { SAHNE, vektorYazisi } from '@/components/sahneler/AgSahnesi.tsx';
import T from '@/lib/dizi-transformer.json';

// Transformer bloğu: blok parça parça dizilir. Gömme artı konum kodu, katman normalleştirmesi, iki başlı nedensel
// dikkat, artık bağlantı, yine normalleştirme, ileri beslemeli katman ve ikinci artık bağlantı. Sahnede son tokenın
// vektörü her parçadan sonra 16 renkli kare olarak görünür. Hesabın tamamı src/lib/transformer.ts'teki ileri'dir.
//
// Sıra karşılaştırması: ilk iki kelimenin yeri değişir, son token aynı kalır. Karar kaydı 008, konum kodu kapalıyken
// aynı kelimelerin iki sırasının aynı çıktıyı verdiğini söyler. Bu model nedensel maskeli ve iki bloklu olduğu için
// ölçülen durum şudur: konum kodu kapalıyken son tokenın birinci bloktaki çıktısı iki sırada aynıdır, fark 1e−15
// düzeyinde, yalnızca toplamaların sırasından gelen yuvarlama. Öteki tokenların çıktısı ve son tokenın ikinci bloktaki
// çıktısı ise değişir: nedensel maske her tokenın kaç token gördüğünü belirler ve bu bir sıra ipucudur. Sahne bunu
// gösterir; maskesiz dikkatte çıktıların yalnızca yer değiştirdiği metinde söylenir.
//
// Varsayılan: yaşlı öğretmen elma yedi cümlesi, birinci blok ve konum kodu açık, yani modelin gerçekte çalıştığı hal.
// Bu cümlede konum kodu açıkken iki sıranın son token farkı iki dilde de görünür büyüklüktedir: Türkçede 0,35,
// İngilizcede 0,19. Öteki cümlelerin çoğunda İngilizce fark 0,02'nin altında kalır ve iki şerit aynı görünür.

const Y: TransformerYapisi = { d: 16, bas: T.bas, blok: T.blok, ff: T.ff };
const AGIRLIK: Readonly<Record<Dil, Agirlik>> = { tr: T.tr.agirlik, en: T.en.agirlik };
// Parametre sayısı ağırlık dizilerinin uzunluklarının toplamıdır: gömme, iki blok, son normalleştirme, çıktı katmanı.
export const PARAMETRE: Readonly<Record<Dil, number>> = {
  tr: Object.values(T.tr.agirlik).reduce((t, v) => t + v.length, 0),
  en: Object.values(T.en.agirlik).reduce((t, v) => t + v.length, 0),
};

// Sahne yerleşimi. Solda parçalar alt alta, ortada son tokenın vektörü, sağda kısa bir yazı.
const BLOK = { x: 12, w: 160, h: 26 } as const;
const SATIR = (k: number) => 26 + 40 * k;
const VEKTOR = { x: 184, hucre: 8 } as const;
const YAZI_X = 440;
// Renk ölçeği: şeridin en büyük değeri tam doygun. Blok çıktısı 10'u aşar, normalleştirilmiş vektör 2 civarındadır;
// tek bir ölçek ya birini soldurur ya ötekini doyurur.
const olcekOf = (...v: (readonly number[])[]) => Math.max(0.5, ...v.flat().map(Math.abs));
// Yazının genişliği: 15 piksel italik, karakter başına 0,6 em. Cümle yazısı sahnenin genişliğine sığmalı.
const YAZI_EM = 15 * 0.6;

export const girdiKelimeleri = (i: number, dil: Dil): string[] => [BITIS, ...ORNEKLER[i]![dil].slice(0, -1)];
// İkinci sıra: ilk iki kelime yer değiştirir. Baştaki nokta ve son token yerinde kalır.
export const takasli = (k: readonly string[]): string[] => [k[0]!, k[2]!, k[1]!, ...k.slice(3)];
const cumleYazisi = (k: readonly string[]) => k.join(' ');

// Sahneye iki dilde de sığan cümleler: iki sıranın yazısı tek satıra sığmalı.
export const CUMLELER: readonly number[] = ORNEKLER.flatMap((_, i) =>
  DILLER.every((dil) => cumleYazisi(girdiKelimeleri(i, dil)).length * YAZI_EM <= SAHNE.genislik - 8) ? [i] : [],
);

const VARSAYILAN = { cumle: CUMLELER.indexOf(5), blok: 1, konum: 1 } as const;

const enBuyukFark = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((x, k) => Math.abs(x - b[k]!)));

function dilHesabi(ornek: number, dil: Dil, blok: number, konum: boolean) {
  const A = AGIRLIK[dil];
  const kelimeler = girdiKelimeleri(ornek, dil);
  const ikinci = takasli(kelimeler);
  const n = kelimeler.length;
  const son = n - 1;
  const ids = kimlikler(dil, kelimeler);
  const sonuc = ileri(A, Y, ids, { konum });
  const b: BlokSonucu = sonuc.bloklar[blok - 1]!;
  // Bloğun girdisi: birinci blokta gömme artı konum kodu, ikincide birinci bloğun çıktısı.
  const girdi = blok === 1 ? sonuc.girdi[son]! : sonuc.bloklar[0]!.cikti[son]!;
  // İleri beslemeli katmanın 64 gizli biriminden ReLU'dan sonra sıfırdan büyük kalanlar.
  const onek = `bloklar.${blok - 1}.`;
  const gizli = carp(al(A, `${onek}linear1.weight`), b.ln2[son]!, al(A, `${onek}linear1.bias`));
  const aktif = gizli.filter((v) => v > 0).length;
  // Son tokenın iki baştaki en büyük dikkat ağırlığı ve baktığı token, 1'den sayılarak.
  const baslar = b.baslar.map((h) => {
    const satir = h.agirlik[son]!;
    const j = satir.reduce((e, x, k) => (x > satir[e]! ? k : e), 0);
    return { agirlik: satir[j]!, hedef: j + 1 };
  });
  // Sıra karşılaştırması: aynı bloğun son token çıktısı iki sırada, konum kodu açık ve kapalı.
  const sonCikti = (k: readonly string[], acik: boolean) => ileri(A, Y, kimlikler(dil, k), { konum: acik }).bloklar[blok - 1]!.cikti[son]!;
  const farkAcik = enBuyukFark(sonCikti(kelimeler, true), sonCikti(ikinci, true));
  const farkKapali = enBuyukFark(sonCikti(kelimeler, false), sonCikti(ikinci, false));
  return {
    kelimeler,
    ikinci,
    n,
    gomme: sonuc.gomme[son]!,
    konumVektoru: konum ? konumKodu(n, Y.d)[son]! : new Array<number>(Y.d).fill(0),
    toplam: sonuc.girdi[son]!,
    girdi,
    b,
    aktif,
    baslar,
    karsilastirma: { a: sonCikti(kelimeler, konum), b: sonCikti(ikinci, konum) },
    farkAcik,
    farkKapali,
  };
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const cumle = Math.min(CUMLELER.length - 1, Math.max(0, Math.round(g['cumle'] ?? VARSAYILAN.cumle)));
  const blok = Math.round(g['blok'] ?? VARSAYILAN.blok) === 2 ? 2 : 1;
  const konum = Math.round(g['konum'] ?? VARSAYILAN.konum) === 0 ? 0 : 1;
  const ornek = CUMLELER[cumle]!;
  const diller = { tr: dilHesabi(ornek, 'tr', blok, konum === 1), en: dilHesabi(ornek, 'en', blok, konum === 1) };
  return { cumle, blok, konum, diller };
}

type Hesap = ReturnType<typeof hesapla>;
type DilSonucu = Hesap['diller'][Dil];

const herDil = (h: Hesap, f: (dil: Dil, o: DilSonucu) => StatePatch): StatePatch => Object.assign({}, ...DILLER.map((dil) => f(dil, h.diller[dil])));

const blokVarligi = (k: number, etiket: string, ek: Record<string, Value> = {}): Record<string, Value> => ({ x: BLOK.x, y: SATIR(k) - BLOK.h / 2, w: BLOK.w, h: BLOK.h, etiket, renk: 'murekkep', opacity: 1, ...ek });
const vektor = (dil: Dil, v: readonly number[], k: number, olcek = olcekOf(v)): Record<string, Value> => ({ dil, x: VEKTOR.x, y: SATIR(k) - VEKTOR.hucre / 2, v: vektorYazisi(v), hucre: VEKTOR.hucre, olcek, opacity: 1 });
const sagYazi = (k: number, etiket: string): Record<string, Value> => ({ x: YAZI_X, y: SATIR(k) + 5, etiket, opacity: 1 });
// Parçalar arasındaki ok: bir bloğun altından sonrakinin üstüne.
const asagiOk = (k: number): Record<string, Value> => ({ x1: BLOK.x + BLOK.w / 2, y1: SATIR(k) + BLOK.h / 2, x2: BLOK.x + BLOK.w / 2, y2: SATIR(k + 1) - BLOK.h / 2, opacity: 1 });
// Artık bağlantı: bloğun girdisinden toplama kutusunun sol kenarına, solda ince bir hat.
const artikOk = (a: number, b: number): Record<string, Value> => ({ x1: 5, y1: SATIR(a) + 2, x2: BLOK.x, y2: SATIR(b), opacity: 1 });

const BLOKLAR = ['blok-girdi', 'blok-ln1', 'blok-dikkat', 'blok-artik1', 'blok-ln2', 'blok-ff', 'blok-artik2'] as const;
const OKLAR = ['ok-1', 'ok-2', 'ok-3', 'ok-4', 'ok-5', 'ok-6', 'ok-artik1', 'ok-artik2'] as const;
const VEKTORLER = ['girdi', 'ln1', 'dikkat', 'artik1', 'ln2', 'ff', 'cikti'] as const;
const SAG_YAZILAR = ['yazi-ln1', 'yazi-dikkat', 'yazi-artik1', 'yazi-ln2', 'yazi-ff', 'yazi-cikti'] as const;

function adimlar(h: Hesap): Step[] {
  const konum = h.konum === 1;
  const ilkBlok = h.blok === 1;
  const sil = (...idler: string[]) => Object.fromEntries(idler.map((id) => [id, null]));
  const dilliSil = (...adlar: string[]) => herDil(h, (dil) => sil(...adlar.map((a) => `${a}-${dil}`)));
  const opak = (idler: readonly string[], opacity: number) => Object.fromEntries(idler.map((id) => [id, { opacity }]));
  return [
    {
      id: konum ? 'konum' : 'konumsuz',
      duration: 1100,
      patch: {
        'blok-girdi': blokVarligi(0, 'girdiBlok'),
        ...herDil(h, (dil, o) => ({
          [`vektor-gomme-${dil}`]: vektor(dil, o.gomme, 0),
          [`vektor-konum-${dil}`]: vektor(dil, o.konumVektoru, 1, 1),
          [`vektor-girdi-${dil}`]: vektor(dil, o.toplam, 2),
        })),
        'yazi-gomme': { x: YAZI_X, y: SATIR(0) + 5, metinTr: h.diller.tr.kelimeler.at(-1)!, metinEn: h.diller.en.kelimeler.at(-1)! },
        'yazi-konum': sagYazi(1, konum ? 'konumKodu' : 'konumKapali'),
        'yazi-toplam': sagYazi(2, 'toplam'),
      },
    },
    {
      id: 'norm',
      duration: 1100,
      patch: {
        ...sil('yazi-gomme', 'yazi-konum', 'yazi-toplam'),
        ...dilliSil('vektor-gomme', 'vektor-konum'),
        'blok-girdi': { etiket: ilkBlok ? 'girdiBlok' : 'oncekiBlok' },
        'blok-ln1': blokVarligi(1, 'normBlok'),
        'ok-1': asagiOk(0),
        ...herDil(h, (dil, o) => ({ [`vektor-girdi-${dil}`]: vektor(dil, o.girdi, 0), [`vektor-ln1-${dil}`]: vektor(dil, o.b.ln1[o.n - 1]!, 1) })),
        'yazi-ln1': sagYazi(1, 'normYazi'),
      },
    },
    {
      id: 'dikkat',
      duration: 1200,
      patch: {
        'blok-dikkat': blokVarligi(2, 'dikkatBlok'),
        'ok-2': asagiOk(1),
        ...herDil(h, (dil, o) => ({ [`vektor-dikkat-${dil}`]: vektor(dil, o.b.dikkat[o.n - 1]!, 2) })),
        'yazi-dikkat': sagYazi(2, 'dikkatYazi'),
      },
    },
    {
      id: 'artik',
      duration: 1100,
      patch: {
        'blok-artik1': blokVarligi(3, 'artikBlok'),
        'ok-3': asagiOk(2),
        'ok-artik1': artikOk(0, 3),
        ...herDil(h, (dil, o) => ({ [`vektor-artik1-${dil}`]: vektor(dil, o.b.artik1[o.n - 1]!, 3) })),
        'yazi-artik1': sagYazi(3, 'artikYazi'),
      },
    },
    {
      id: 'ileri',
      duration: 1200,
      patch: {
        'blok-ln2': blokVarligi(4, 'normBlok'),
        'blok-ff': blokVarligi(5, 'ffBlok'),
        'ok-4': asagiOk(3),
        'ok-5': asagiOk(4),
        ...herDil(h, (dil, o) => ({ [`vektor-ln2-${dil}`]: vektor(dil, o.b.ln2[o.n - 1]!, 4), [`vektor-ff-${dil}`]: vektor(dil, o.b.ff[o.n - 1]!, 5) })),
        'yazi-ln2': sagYazi(4, 'norm2Yazi'),
        'yazi-ff': sagYazi(5, 'ffYazi'),
      },
    },
    {
      id: 'cikti',
      duration: 1100,
      patch: {
        'blok-artik2': blokVarligi(6, 'artikBlok'),
        'ok-6': asagiOk(5),
        'ok-artik2': artikOk(3, 6),
        ...herDil(h, (dil, o) => ({ [`vektor-cikti-${dil}`]: vektor(dil, o.b.cikti[o.n - 1]!, 6) })),
        'yazi-cikti': sagYazi(6, 'ciktiYazi'),
      },
    },
    {
      // Karşılaştırma: blok kutuları silinmez, görünmez olur; özette geri gelir.
      id: ilkBlok ? 'sira-ilk' : 'sira-ikinci',
      duration: 1400,
      patch: {
        ...opak(BLOKLAR, 0),
        ...opak(OKLAR, 0),
        ...dilliSil(...VEKTORLER.map((v) => `vektor-${v}`)),
        ...sil(...SAG_YAZILAR),
        'yazi-baslik': { x: 280, y: 30, etiket: konum ? 'siraBaslikAcik' : 'siraBaslikKapali' },
        'yazi-sira-a': { x: 280, y: 70, metinTr: cumleYazisi(h.diller.tr.kelimeler), metinEn: cumleYazisi(h.diller.en.kelimeler) },
        'yazi-sira-b': { x: 280, y: 140, metinTr: cumleYazisi(h.diller.tr.ikinci), metinEn: cumleYazisi(h.diller.en.ikinci) },
        ...herDil(h, (dil, o) => ({
          [`vektor-sira-a-${dil}`]: { dil, x: 168, y: 82, v: vektorYazisi(o.karsilastirma.a), hucre: 14, olcek: olcekOf(o.karsilastirma.a, o.karsilastirma.b) },
          [`vektor-sira-b-${dil}`]: { dil, x: 168, y: 152, v: vektorYazisi(o.karsilastirma.b), hucre: 14, olcek: olcekOf(o.karsilastirma.a, o.karsilastirma.b) },
        })),
        'yazi-fark-acik': { x: 280, y: 220, etiket: 'farkAcik' },
        'yazi-fark-kapali': { x: 280, y: 248, etiket: 'farkKapali' },
      },
    },
    {
      id: 'ozet',
      duration: 700,
      patch: {
        ...sil('yazi-baslik', 'yazi-sira-a', 'yazi-sira-b', 'yazi-fark-acik', 'yazi-fark-kapali'),
        ...dilliSil('vektor-sira-a', 'vektor-sira-b'),
        ...opak(BLOKLAR, 1),
        ...opak(OKLAR, 1),
        'yazi-parametre': { x: 280, y: 306, etiket: 'parametre' },
        'yazi-gpt': { x: 280, y: 328, etiket: 'gpt' },
      },
    },
  ];
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const { tr, en } = h.diller;
  // Konum kodu kapalıyken birinci bloktaki fark 1e−15 düzeyinde yuvarlamadır; metinde 0 yazılır.
  const fark = (x: number) => (x < 1e-12 ? 0 : x);
  const deger = {
    blok: h.blok,
    konum: h.konum,
    d: Y.d,
    ff: Y.ff,
    nTr: tr.n,
    nEn: en.n,
    pTr: tr.n - 1,
    pEn: en.n - 1,
    parametreTr: PARAMETRE.tr,
    parametreEn: PARAMETRE.en,
  };
  const hesap = {
    aktifTr: tr.aktif,
    aktifEn: en.aktif,
    bas1Tr: Math.round(100 * tr.baslar[0]!.agirlik),
    bas1En: Math.round(100 * en.baslar[0]!.agirlik),
    hedef1Tr: tr.baslar[0]!.hedef,
    hedef1En: en.baslar[0]!.hedef,
    bas2Tr: Math.round(100 * tr.baslar[1]!.agirlik),
    bas2En: Math.round(100 * en.baslar[1]!.agirlik),
    hedef2Tr: tr.baslar[1]!.hedef,
    hedef2En: en.baslar[1]!.hedef,
    farkAcikTr: fark(tr.farkAcik),
    farkAcikEn: fark(en.farkAcik),
    farkKapaliTr: fark(tr.farkKapali),
    farkKapaliEn: fark(en.farkKapali),
  };
  return { timeline: { initial: { deger, hesap }, steps: adimlar(h) } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'transformer',
  sira: 10,
  sahne: { tur: 'ag' },
  onKosul: ['diziler/self-attention', 'derin-egitim/batch-normalization'],
  ilgili: ['diziler/dil-modeli', 'evrisimli-aglar/resnet'],
  girdiler: [
    { id: 'cumle', min: 0, max: CUMLELER.length - 1, adim: 1, varsayilan: VARSAYILAN.cumle },
    { id: 'blok', min: 1, max: 2, adim: 1, varsayilan: VARSAYILAN.blok },
    { id: 'konum', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.konum },
  ],
  uret,
  defter: {
    // Defter Türkçe modeli kullanır: seçili bloğun son token çıktısı, açık birim sayısı ve iki sıra arasındaki
    // en büyük fark, konum kodu açık ve kapalı.
    hesapla: (g) => {
      const o = hesapla(g).diller.tr;
      return [...o.b.cikti[o.n - 1]!, o.aktif, o.farkAcik, o.farkKapali];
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
        'c = CUMLELER[{cumle:t}]',
        'ids = [SOZLUK.index(w) for w in c]',
        'n, d = len(ids), 16',
        'p = np.arange(n)[:, None]',
        'f = np.exp(np.arange(0, d, 2)',
        '           * -np.log(10000) / d)',
        'P = np.zeros((n, d))',
        'P[:, 0::2] = np.sin(p * f)',
        'P[:, 1::2] = np.cos(p * f)',
        'E = A["gomme.weight"].reshape(-1, d)',
        'x = E[ids] + P * {konum:t}',
        '',
        '',
        'def g(j, k):',
        '    return A["bloklar.%d.%s" % (j, k)]',
        '',
        '',
        'def ln(x, w, b):',
        '    m = x.mean(1)[:, None]',
        '    s = x.var(1)[:, None]',
        '    y = (x - m) / np.sqrt(s + 1e-5)',
        '    return y * w + b',
        '',
        '',
        'M = np.triu(np.ones((n, n)), 1) > 0',
        's = "self_attn."',
        'for j in range({blok:t}):',
        '    h = ln(x, g(j, "norm1.weight"),',
        '           g(j, "norm1.bias"))',
        '    W = g(j, s + "in_proj_weight")',
        '    W = W.reshape(3 * d, d)',
        '    B = g(j, s + "in_proj_bias")',
        '    Q = h @ W.T + B',
        '    Q = Q.reshape(n, 3, 2, 8)',
        '    q, k, v = Q.transpose(1, 2, 0, 3)',
        '    kT = k.swapaxes(1, 2)',
        '    S = q @ kT / np.sqrt(8)',
        '    S[:, M] = -np.inf',
        '    m = S.max(2)[..., None]',
        '    e = np.exp(S - m)',
        '    a = e / e.sum(2)[..., None]',
        '    o = (a @ v).transpose(1, 0, 2)',
        '    Wo = g(j, s + "out_proj.weight")',
        '    Bo = g(j, s + "out_proj.bias")',
        '    Wo = Wo.reshape(d, d)',
        '    o = o.reshape(n, d) @ Wo.T',
        '    x = x + o + Bo',
        '    h = ln(x, g(j, "norm2.weight"),',
        '           g(j, "norm2.bias"))',
        '    W1 = g(j, "linear1.weight")',
        '    W1 = W1.reshape(64, d)',
        '    b1 = g(j, "linear1.bias")',
        '    z = np.maximum(h @ W1.T + b1, 0)',
        '    W2 = g(j, "linear2.weight")',
        '    W2 = W2.reshape(d, 64)',
        '    b2 = g(j, "linear2.bias")',
        '    x = x + z @ W2.T + b2',
        'print(x[-1])',
        'print((z[-1] > 0).sum())',
      ],
      isaret: {
        konum: [8, 9, 10, 11, 12, 13, 15],
        konumsuz: [15],
        norm: [22, 23, 24, 25, 26, 32, 33],
        dikkat: [34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50],
        artik: [51],
        ileri: [52, 53, 54, 55, 56, 57, 58, 59, 60, 63],
        cikti: [61, 62],
        'sira-ilk': [15, 29, 42],
        'sira-ikinci': [29, 31, 42],
        ozet: [31, 62],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import math',
        'import torch',
        'import torch.nn as nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'A = {k: torch.tensor(v)',
        '     for k, v in AGIRLIK.items()}',
        'c = CUMLELER[{cumle:t}]',
        'ids = [SOZLUK.index(w) for w in c]',
        'n = len(ids)',
        'p = torch.arange(n)[:, None]',
        'f = torch.exp(torch.arange(0, 16, 2)',
        '    * -math.log(10000) / 16)',
        'x = A["gomme.weight"].view(-1, 16)',
        'x = x[ids].clone()',
        'if {konum:t}:',
        '    x[:, 0::2] += torch.sin(p * f)',
        '    x[:, 1::2] += torch.cos(p * f)',
        'M = torch.full((n, n), -math.inf)',
        'M = M.triu(1)',
        'for j in range({blok:t}):',
        '    L = nn.TransformerEncoderLayer(',
        '        16, 2, 64, dropout=0.0,',
        '        batch_first=True,',
        '        norm_first=True)',
        '    sd = L.state_dict()',
        '    o = "bloklar.%d." % j',
        '    L.load_state_dict({k: A[o + k]',
        '        .view_as(sd[k]) for k in sd})',
        '    x = L(x[None], src_mask=M,',
        '          is_causal=True)[0]',
        'print(x[-1].detach())',
      ],
      isaret: {
        konum: [11, 12, 13, 16, 17, 18],
        konumsuz: [16],
        norm: [22, 25],
        dikkat: [19, 20, 22, 23],
        artik: [25, 30],
        ileri: [23],
        cikti: [30, 31, 32],
        'sira-ilk': [16, 19, 20],
        'sira-ikinci': [19, 20, 21],
        ozet: [21, 22, 32],
      },
    },
  },
});
