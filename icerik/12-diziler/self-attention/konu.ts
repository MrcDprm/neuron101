import type { StatePatch, Step, Value } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { BITIS, DILLER, kimlikler, ORNEKLER, type Dil } from '@/lib/dizi.ts';
import { ileri, type BasSonucu, type TransformerYapisi } from '@/lib/transformer.ts';
import type { Agirlik } from '@/lib/yinelemeli.ts';
import { adGenisligi, hucreYazisi, SAHNE } from '@/components/sahneler/TezgahSahnesi.tsx';
import T from '@/lib/dizi-transformer.json';

// Self-attention: transformer dil modelinin ilk bloğundan bir baş. Katman normalleştirmesinden çıkan kelime
// vektörleri üç matrisle çarpılır ve Q, K, V çıkar; Q Kᵀ / √8 skor matrisidir, nedensel maske köşegenin üstünü
// kapatır, softmax her satırı ağırlıklara çevirir ve ağırlıklar V ile çarpılır. Hesabın tamamı
// src/lib/transformer.ts'teki ileri'dir; burada yalnızca ilk bloğun bir başı okunur.
// Varsayılan: sahneye sığan en uzun cümle, ilk baş, maske açık, 7. token. Bu satırda iki dilde de ağırlığın çoğu tek
// bir tokena gider: Türkçede yüzde 77 ile 6. token, İngilizcede yüzde 67 ile 4. token. Maske kapatılınca İngilizcede
// aynı satırın ağırlığının çoğu sonraki tokenlara kayar.

const Y: TransformerYapisi = { d: 16, bas: T.bas, blok: T.blok, ff: T.ff };
const AGIRLIK: Readonly<Record<Dil, Agirlik>> = { tr: T.tr.agirlik, en: T.en.agirlik };
// Bir başın boyutu: 16 boyut iki başa bölünür.
export const DK = Y.d / Y.bas;

// Tezgahın ölçüleri. Hücre yazısı küçük, 12 piksel; karakter başına 0,68 em ve iki yanda 3 piksel. Satır en az 18
// piksel yüksek olmalı ki küçük yazı okunsun.
const KUCUK_EM = 12 * 0.68;
const PAY = 2;
const SATIR_EN_AZ = 18;
const SATIR_EN_COK = 26;
// Matris kutusunun sabit payları, TezgahSahnesi'ndeki matrisKutusu ile aynı: satır adlarının sağında 14 piksel,
// sağda 8 piksel; sütun adları yoksa üstte 30 piksel, altta 26 piksel.
const AD_SAG = 14;
const SAG = 8;
const UST_ADSIZ = 30;
const ALT = 26;

// Modelin girdisi: cümle sonu tokenı artı cümle, son nokta hariç. Uzunluğu cümlenin token sayısına eşittir.
export const girdiKelimeleri = (i: number, dil: Dil): string[] => [BITIS, ...ORNEKLER[i]![dil].slice(0, -1)];

interface DilSonucu {
  readonly kelimeler: readonly string[];
  readonly maskeli: readonly BasSonucu[];
  readonly maskesiz: readonly BasSonucu[];
}

function calistir(i: number, dil: Dil): DilSonucu {
  const kelimeler = girdiKelimeleri(i, dil);
  const ids = kimlikler(dil, kelimeler);
  const ilk = (maske: boolean) => ileri(AGIRLIK[dil], Y, ids, { maske }).bloklar[0]!.baslar;
  return { kelimeler, maskeli: ilk(true), maskesiz: ilk(false) };
}

interface Duzen {
  // Skor ve ağırlık matrisinin hücre genişliği, 8 sütunlu Q, K, V ve çıktının hücre genişliği, ortak satır yüksekliği.
  readonly genisSkor: number;
  readonly genisVektor: number;
  readonly yukseklik: number;
  // Satır adlarının kapladığı genişlik ve dik sütun adlarının kapladığı yükseklik.
  readonly sol: number;
  readonly ust: number;
}

const yaziGenisligi = (m: { basamak: number }, v: number, dil: Dil) => hucreYazisi(m, v, dil).length * KUCUK_EM + 6;
const enGenis = (degerler: readonly number[], basamak: number, dil: Dil) => Math.ceil(Math.max(...degerler.map((v) => yaziGenisligi({ basamak }, v, dil))));

// Bir cümlenin bir dildeki yerleşimi; sahneye sığmıyorsa null. Hücre genişliği iki başın ve iki maske durumunun en
// geniş sayısına göre seçilir: baş ya da maske değişince matris yerinden oynamaz.
function duzenle(s: DilSonucu, dil: Dil): Duzen | null {
  const n = s.kelimeler.length;
  const baslar = [...s.maskeli, ...s.maskesiz];
  const skorlar = baslar.flatMap((b) => b.skor.flat());
  const genisSkor = Math.max(enGenis(skorlar, 1, dil), enGenis([100], 0, dil));
  const vektorler = baslar.flatMap((b) => [...b.q.flat(), ...b.k.flat(), ...b.v.flat(), ...b.cikti.flat()]);
  const genisVektor = enGenis(vektorler, 1, dil);
  const adGenis = Math.max(...s.kelimeler.map(adGenisligi));
  const sol = adGenis + AD_SAG;
  const ust = adGenis + 8;
  const yukseklik = Math.min(SATIR_EN_COK, Math.floor((SAHNE.yukseklik - 2 * PAY - ust - ALT) / n));
  const sigar = yukseklik >= SATIR_EN_AZ && n * genisSkor + sol + SAG <= SAHNE.genislik - 2 * PAY && DK * genisVektor + sol + SAG <= SAHNE.genislik - 2 * PAY;
  return sigar ? { genisSkor, genisVektor, yukseklik, sol, ust } : null;
}

interface Cumle {
  readonly ornek: number;
  readonly dil: Readonly<Record<Dil, DilSonucu & { readonly duzen: Duzen }>>;
}

// Sahneye iki dilde de sığan cümleler, örnek sırasıyla. Uzun cümlelerde n × n skor matrisi tezgahın 320 piksel
// yüksekliğine ya da 560 piksel genişliğine sığmaz; İngilizce cümleler Türkçeden uzun olduğu için sınırı onlar çizer.
export const CUMLELER: readonly Cumle[] = ORNEKLER.flatMap((_, ornek) => {
  const sonuc = {} as Record<Dil, DilSonucu & { duzen: Duzen }>;
  for (const dil of DILLER) {
    const s = calistir(ornek, dil);
    const duzen = duzenle(s, dil);
    if (!duzen) return [];
    sonuc[dil] = { ...s, duzen };
  }
  return [{ ornek, dil: sonuc }];
});

const ENUZUN = Math.max(...CUMLELER.map((c) => c.dil.en.kelimeler.length));
export const EN_UZUN_TOKEN = Math.max(...CUMLELER.flatMap((c) => DILLER.map((d) => c.dil[d].kelimeler.length)));
const VARSAYILAN = { cumle: CUMLELER.findIndex((c) => c.dil.en.kelimeler.length === ENUZUN), bas: 1, maske: 1, adim: 7 } as const;

export function hesapla(g: Readonly<Record<string, number>>) {
  const cumle = Math.min(CUMLELER.length - 1, Math.max(0, Math.round(g['cumle'] ?? VARSAYILAN.cumle)));
  const bas = Math.round(g['bas'] ?? VARSAYILAN.bas) === 2 ? 2 : 1;
  const maske = Math.round(g['maske'] ?? VARSAYILAN.maske) === 0 ? 0 : 1;
  const adim = Math.min(EN_UZUN_TOKEN, Math.max(1, Math.round(g['adim'] ?? VARSAYILAN.adim)));
  const c = CUMLELER[cumle]!;
  const diller = Object.fromEntries(
    DILLER.map((dil) => {
      const s = c.dil[dil];
      const n = s.kelimeler.length;
      // Adım her dilde o dilin uzunluğuna sığdırılır: Türkçe cümle daha kısadır.
      const i = Math.min(adim, n) - 1;
      const b = (maske ? s.maskeli : s.maskesiz)[bas - 1]!;
      const satir = b.agirlik[i]!;
      const hedef = satir.reduce((e, x, j) => (x > satir[e]! ? j : e), 0);
      const gelecek = s.maskesiz[bas - 1]!.agirlik[i]!.slice(i + 1).reduce((t, x) => t + x, 0);
      return [dil, { s, n, i, b, hedef, gelecek }] as const;
    }),
  ) as Record<Dil, { s: Cumle['dil'][Dil]; n: number; i: number; b: BasSonucu; hedef: number; gelecek: number }>;
  return { cumle, bas, maske, adim, diller };
}

type Hesap = ReturnType<typeof hesapla>;

// Matris varlığı: hücreler v{i}_{j}, maske m{i}_{j}; satır adları kelimeler.
function matris(dil: Dil, ad: string, M: readonly (readonly number[])[], x: number, y: number, ek: Record<string, Value>): Record<string, Value> {
  const e: Record<string, Value> = { dil, ad, satir: M.length, sutun: M[0]!.length, x, y, kucuk: 1, ...ek };
  M.forEach((r, i) => r.forEach((v, j) => (e[`v${i}_${j}`] = v)));
  return e;
}

// 8 sütunlu matrislerin yeri: yatayda ve dikeyde ortalanmış, satır adları solda.
function vektorYeri(d: Duzen, n: number) {
  const w = DK * d.genisVektor + d.sol + SAG;
  const h = n * d.yukseklik + UST_ADSIZ + ALT;
  return { x: Math.round((SAHNE.genislik - w) / 2 + d.sol), y: Math.round((SAHNE.yukseklik - h) / 2 + UST_ADSIZ) };
}

// n × n matrisin yeri: sütun adları üstte dik.
function karesiYeri(d: Duzen, n: number) {
  const w = n * d.genisSkor + d.sol + SAG;
  const h = n * d.yukseklik + d.ust + ALT;
  return { x: Math.round((SAHNE.genislik - w) / 2 + d.sol), y: Math.round((SAHNE.yukseklik - h) / 2 + d.ust) };
}

const maskeAlanlari = (n: number, acik: boolean): Record<string, Value> => {
  const e: Record<string, Value> = {};
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) e[`m${i}_${j}`] = acik && j > i ? 1 : 0;
  return e;
};

// Her dil için bir yama: aynı adımda iki dilin varlıkları birlikte yazılır, sahne yalnızca kendi dilininkini çizer.
function herDil(h: Hesap, f: (dil: Dil, o: Hesap['diller'][Dil]) => StatePatch): StatePatch {
  return Object.assign({}, ...DILLER.map((dil) => f(dil, h.diller[dil])));
}

function vektorMatrisi(ad: string, kaynak: 'q' | 'k' | 'v' | 'cikti') {
  return (dil: Dil, o: Hesap['diller'][Dil]): Record<string, Value> => {
    const d = o.s.duzen;
    const { x, y } = vektorYeri(d, o.n);
    return matris(dil, ad, o.b[kaynak], x, y, { basamak: 1, hucreGenislik: d.genisVektor, hucreYukseklik: d.yukseklik, satirAd: o.s.kelimeler.join('|') });
  };
}

function skorMatrisi(dil: Dil, o: Hesap['diller'][Dil], maske: boolean): Record<string, Value> {
  const d = o.s.duzen;
  const { x, y } = karesiYeri(d, o.n);
  const adlar = o.s.kelimeler.join('|');
  return matris(dil, 'skor', o.b.skor, x, y, { basamak: 1, isi: 0, hucreGenislik: d.genisSkor, hucreYukseklik: d.yukseklik, satirAd: adlar, sutunAd: adlar, ...maskeAlanlari(o.n, maske) });
}

// Ağırlıklar yüzde olarak, tam sayı; ısı boyaması yüzde 100'de tam koyu.
const agirlikAlanlari = (o: Hesap['diller'][Dil]): Record<string, Value> => {
  const e: Record<string, Value> = { ad: 'agirlik', basamak: 0, isi: 1, isiEnCok: 100 };
  o.b.agirlik.forEach((r, i) => r.forEach((v, j) => (e[`v${i}_${j}`] = 100 * v)));
  return e;
};

const satirVurgusu = (dil: Dil, matrisAdi: string, i: number) => ({ dil, matris: matrisAdi, tip: 'satir', i });
const hucreVurgusu = (dil: Dil, matrisAdi: string, i: number, j: number) => ({ dil, matris: matrisAdi, tip: 'hucre', i, j });

function adimlar(h: Hesap): Step[] {
  const maske = h.maske === 1;
  const sil = (...adlar: string[]) => herDil(h, (dil) => Object.fromEntries(adlar.map((a) => [`${a}-${dil}`, null])));
  return [
    {
      id: 'sorgu',
      duration: 1000,
      patch: herDil(h, (dil, o) => ({ [`matris-q-${dil}`]: vektorMatrisi('Q', 'q')(dil, o), [`vurgu-satir-${dil}`]: satirVurgusu(dil, 'Q', o.i) })),
    },
    {
      id: 'anahtar',
      duration: 1000,
      patch: { ...sil('matris-q', 'vurgu-satir'), ...herDil(h, (dil, o) => ({ [`matris-k-${dil}`]: vektorMatrisi('K', 'k')(dil, o) })) },
    },
    {
      id: 'skor',
      duration: 1200,
      patch: {
        ...sil('matris-k'),
        ...herDil(h, (dil, o) => ({
          [`matris-s-${dil}`]: skorMatrisi(dil, o, false),
          [`vurgu-satir-${dil}`]: satirVurgusu(dil, 'skor', o.i),
          [`vurgu-hucre-${dil}`]: hucreVurgusu(dil, 'skor', o.i, o.hedef),
        })),
      },
    },
    {
      id: maske ? 'maske' : 'maskesiz',
      duration: 1100,
      patch: herDil(h, (dil, o) => ({ [`matris-s-${dil}`]: maskeAlanlari(o.n, maske), [`vurgu-hucre-${dil}`]: null })),
    },
    {
      id: 'softmax',
      duration: 1200,
      patch: herDil(h, (dil, o) => ({
        [`matris-s-${dil}`]: agirlikAlanlari(o),
        [`vurgu-satir-${dil}`]: satirVurgusu(dil, 'agirlik', o.i),
        [`vurgu-hucre-${dil}`]: hucreVurgusu(dil, 'agirlik', o.i, o.hedef),
      })),
    },
    {
      id: 'deger',
      duration: 1100,
      patch: {
        ...sil('matris-s', 'vurgu-hucre'),
        ...herDil(h, (dil, o) => ({ [`matris-v-${dil}`]: vektorMatrisi('V', 'v')(dil, o), [`vurgu-satir-${dil}`]: satirVurgusu(dil, 'V', o.hedef) })),
      },
    },
    {
      id: 'cikti',
      duration: 1100,
      patch: {
        ...sil('matris-v'),
        ...herDil(h, (dil, o) => ({ [`matris-o-${dil}`]: vektorMatrisi('cikti', 'cikti')(dil, o), [`vurgu-satir-${dil}`]: satirVurgusu(dil, 'cikti', o.i) })),
      },
    },
    {
      id: 'ozet',
      duration: 600,
      patch: {
        ...sil('matris-o', 'vurgu-satir'),
        ...herDil(h, (dil, o) => ({ [`matris-a-${dil}`]: { ...skorMatrisi(dil, o, maske), ...agirlikAlanlari(o) } })),
      },
    },
  ];
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const { tr, en } = h.diller;
  const deger = {
    bas: h.bas,
    dk: DK,
    kok: Math.sqrt(DK),
    maske: h.maske,
    nTr: tr.n,
    nEn: en.n,
    adimTr: tr.i + 1,
    adimEn: en.i + 1,
  };
  const yuzde = (o: typeof tr) => Math.round(100 * o.b.agirlik[o.i]![o.hedef]!);
  const hesap = {
    hedefTr: tr.hedef + 1,
    hedefEn: en.hedef + 1,
    agirlikTr: yuzde(tr),
    agirlikEn: yuzde(en),
    skorTr: tr.b.skor[tr.i]![tr.hedef]!,
    skorEn: en.b.skor[en.i]![en.hedef]!,
    gelecekTr: Math.round(100 * tr.gelecek),
    gelecekEn: Math.round(100 * en.gelecek),
    gizliTr: h.maske ? (tr.n * (tr.n - 1)) / 2 : 0,
    gizliEn: h.maske ? (en.n * (en.n - 1)) / 2 : 0,
  };
  return { timeline: { initial: { deger, hesap }, steps: adimlar(h) } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'self-attention',
  sira: 9,
  sahne: { tur: 'tezgah' },
  onKosul: ['diziler/dikkat', 'matematik/matris-carpimi', 'sinir-agi/softmax'],
  ilgili: ['diziler/transformer', 'diziler/kelime-gommeleri'],
  girdiler: [
    { id: 'cumle', min: 0, max: CUMLELER.length - 1, adim: 1, varsayilan: VARSAYILAN.cumle },
    { id: 'bas', min: 1, max: 2, adim: 1, varsayilan: VARSAYILAN.bas },
    { id: 'maske', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.maske },
    { id: 'adim', min: 1, max: EN_UZUN_TOKEN, adim: 1, varsayilan: VARSAYILAN.adim },
  ],
  uret,
  defter: {
    // Defter Türkçe modeli kullanır: seçili tokenın ağırlık satırı ve çıktı satırı.
    hesapla: (g) => {
      const o = hesapla(g).diller.tr;
      return [...o.b.agirlik[o.i]!, ...o.b.cikti[o.i]!];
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
        'n, d, h = len(ids), 16, {bas:t} - 1',
        'p = np.arange(n)[:, None]',
        'f = np.exp(np.arange(0, d, 2)',
        '           * -np.log(10000) / d)',
        'E = A["gomme.weight"].reshape(-1, d)',
        'x = E[ids].copy()',
        'x[:, 0::2] += np.sin(p * f)',
        'x[:, 1::2] += np.cos(p * f)',
        'o = "bloklar.0."',
        'm = x.mean(1, keepdims=True)',
        's = x.var(1, keepdims=True)',
        'x = (x - m) / np.sqrt(s + 1e-5)',
        'x = (x * A[o + "norm1.weight"]',
        '     + A[o + "norm1.bias"])',
        'W = A[o + "self_attn.in_proj_weight"]',
        'B = A[o + "self_attn.in_proj_bias"]',
        'W = W.reshape(3 * d, d)',
        'Q, K, V = np.split(x @ W.T + B, 3, 1)',
        'b = slice(8 * h, 8 * h + 8)',
        'q, k, v = Q[:, b], K[:, b], V[:, b]',
        'S = q @ k.T / np.sqrt(8)',
        'if {maske:t}:',
        '    S[np.triu_indices(n, 1)] = -np.inf',
        'e = np.exp(S - S.max(1)[:, None])',
        'a = e / e.sum(1)[:, None]',
        'O = a @ v',
        'i = min({adim:t}, n) - 1',
        'print(np.round(100 * a[i]))',
        'print(O[i])',
      ],
      isaret: {
        sorgu: [21, 22, 23, 24, 25, 26],
        anahtar: [24, 26],
        skor: [27],
        maske: [28, 29],
        maskesiz: [28],
        softmax: [30, 31, 34],
        deger: [26],
        cikti: [32, 35],
        ozet: [27, 30, 31, 32],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import math',
        'import torch',
        'import torch.nn as nn',
        'import torch.nn.functional as F',
        'torch.set_default_dtype(torch.float64)',
        '',
        'A = {k: torch.tensor(v)',
        '     for k, v in AGIRLIK.items()}',
        'c = CUMLELER[{cumle:t}]',
        'ids = [SOZLUK.index(w) for w in c]',
        'n, h = len(ids), {bas:t} - 1',
        'p = torch.arange(n)[:, None]',
        'f = torch.exp(torch.arange(0, 16, 2)',
        '    * -math.log(10000) / 16)',
        'x = A["gomme.weight"].view(-1, 16)',
        'x = x[ids].clone()',
        'x[:, 0::2] += torch.sin(p * f)',
        'x[:, 1::2] += torch.cos(p * f)',
        'o = "bloklar.0."',
        'x = F.layer_norm(x, (16,),',
        '    A[o + "norm1.weight"],',
        '    A[o + "norm1.bias"])',
        'mha = nn.MultiheadAttention(16, 2)',
        'sd = mha.state_dict()',
        'mha.load_state_dict({k: A[',
        '    o + "self_attn." + k]',
        '    .view_as(sd[k]) for k in sd})',
        'M = torch.full((n, n), -math.inf)',
        'M = M.triu(1) if {maske:t} else None',
        '_, a = mha(x, x, x, attn_mask=M,',
        '    average_attn_weights=False)',
        'W = mha.in_proj_weight',
        'B = mha.in_proj_bias',
        'q, k, v = (x @ W.T + B).split(16, 1)',
        'b = slice(8 * h, 8 * h + 8)',
        'O = F.scaled_dot_product_attention(',
        '    q[:, b], k[:, b], v[:, b],',
        '    is_causal=bool({maske:t}))',
        'i = min({adim:t}, n) - 1',
        'print((100 * a[h, i]).round())',
        'print(O[i])',
      ],
      isaret: {
        sorgu: [23, 24, 25, 26, 27, 32, 33, 34],
        anahtar: [34],
        skor: [30, 36, 37],
        maske: [28, 29, 38],
        maskesiz: [29],
        softmax: [30, 31, 40],
        deger: [34, 35],
        cikti: [36, 37, 41],
        ozet: [39, 40, 41],
      },
    },
  },
});
