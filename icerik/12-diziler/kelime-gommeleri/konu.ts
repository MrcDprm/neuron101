import type { StatePatch, Step, Value } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { sabitSayi } from '@/lib/bicim.ts';
import { benzetme, DILLER, enYakinlar, kimlikler, kosinus, nokta, ORNEKLER, pcaIki, SOZLUK, type Dil } from '@/lib/dizi.ts';
import GOMME from '@/lib/dizi-gomme.json';

// Kelime gömmeleri: one-hot gösterimde her kelime ötekilere eşit uzaktır; skip-gram'ın öğrendiği 16 boyutlu
// vektörlerde benzer kelimeler yakın durur. Vektörler her dil için ayrı eğitildi, bu yüzden düzlemdeki yerler ve
// komşular dile göre değişir: Türkçe sayfa Türkçe vektörleri, İngilizce sayfa İngilizce vektörleri gösterir.
// Varsayılan kelime kedi: komşuları köpek, kediler ve kuş, iki dilde de çizilen kümenin içinde kalır.
// Adım yamaları burada parça parça kurulur; StatePatch salt okunur olduğu için yazılabilir eşi.
type Yama = Record<string, Record<string, Value> | null>;

const VARSAYILAN = { kelime: 0, benzetme: 0 } as const;
const BOYUT = 16;

// Düzlemde çizilen kelimeler: 6 tekil ve 6 çoğul canlı, 3 yiyecek, 3 fiil. Tekil ve çoğul çiftleri birlikte
// olunca PCA'nın iki bileşeninden biri sayıyı ayırır; benzetme oku böylece düzlemde de görünür boydadır.
export const KUME: readonly { readonly tr: string; readonly en: string }[] = [
  { tr: 'kedi', en: 'cat' },
  { tr: 'köpek', en: 'dog' },
  { tr: 'kuş', en: 'bird' },
  { tr: 'inek', en: 'cow' },
  { tr: 'çocuk', en: 'child' },
  { tr: 'öğretmen', en: 'teacher' },
  { tr: 'kediler', en: 'cats' },
  { tr: 'köpekler', en: 'dogs' },
  { tr: 'kuşlar', en: 'birds' },
  { tr: 'inekler', en: 'cows' },
  { tr: 'çocuklar', en: 'children' },
  { tr: 'öğretmenler', en: 'teachers' },
  { tr: 'süt', en: 'milk' },
  { tr: 'ekmek', en: 'bread' },
  { tr: 'et', en: 'meat' },
  { tr: 'içer', en: 'drinks' },
  { tr: 'yer', en: 'eats' },
  { tr: 'izler', en: 'watches' },
];
const GRUPLAR = [
  { ad: 'canlilar', bas: 0, son: 12, renk: 'rota', yukari: true },
  { ad: 'yiyecekler', bas: 12, son: 15, renk: 'gol', yukari: true },
  { ad: 'fiiller', bas: 15, son: 18, renk: 'pirinc', yukari: false },
] as const;

// Benzetmeler a − b + c: KUME'deki sıralarıyla. Dördü de iki dilde, 16 boyutta en yakın kelime olarak beklenen
// sonucu verir; sonuc karşılaştırma içindir, hesap benzetme() ile yapılır.
export const BENZETMELER = [
  { a: 6, b: 0, c: 1, sonuc: 7 },
  { a: 0, b: 6, c: 7, sonuc: 1 },
  { a: 8, b: 2, c: 3, sonuc: 9 },
  { a: 10, b: 4, c: 5, sonuc: 11 },
] as const;

// One-hot üçgeni: kedi, köpek ve süt. Üçü de birbirine √2 uzaktır; düzlemde eşkenar üçgen olarak çizilir.
const UCGEN = [0, 1, 12] as const;
const UCGEN_YER = [
  [-1.6, -1.2],
  [1.6, -1.2],
  [0, 1.57],
] as const;

// Skip-gram örneği: ORNEKLER[1], büyük kedi kuşları izler. Ortadaki kelime kedi; pencere 2, eğitimdeki gibi.
const SKIP_CUMLE = 1;
const SKIP_ORTA = { tr: 'kedi', en: 'cat' } as const;
export const PENCERE = 2;

const vektorler = (dil: Dil): number[][] => {
  const v = GOMME[dil].vektor;
  return Array.from({ length: v.length / BOYUT }, (_, i) => v.slice(i * BOYUT, (i + 1) * BOYUT));
};
const V: Readonly<Record<Dil, number[][]>> = { tr: vektorler('tr'), en: vektorler('en') };
const kumeKimlik = (dil: Dil) => kimlikler(dil, KUME.map((k) => k[dil]));

// Skip-gram çiftleri: bir kelime, iki yanındaki PENCERE kadar kelimeyle çift olur. Cümle sonu sayılmaz.
export function skipCiftleri(kelimeler: readonly string[]): [string, string][] {
  const k = kelimeler.filter((w) => w !== '.');
  return k.flatMap((a, i) => k.flatMap((b, j) => (j !== i && Math.abs(i - j) <= PENCERE ? [[a, b] as [string, string]] : [])));
}

// Bir dilin düzlemi: kümenin PCA izdüşümü ve kümenin dışındaki bir kelimeyi aynı düzleme indiren izdüşüm.
function duzlemOf(dil: Dil) {
  const ids = kumeKimlik(dil);
  const X = ids.map((i) => V[dil][i]!);
  const p = pcaIki(X);
  const ort = Array.from({ length: BOYUT }, (_, j) => X.reduce((t, r) => t + r[j]!, 0) / X.length);
  const izdus = (i: number): [number, number] => {
    const m = V[dil][i]!.map((x, j) => x - ort[j]!);
    return [nokta(m, p.bilesenler[0]!), nokta(m, p.bilesenler[1]!)];
  };
  return { ids, izdusum: p.izdusum, aciklanan: p.aciklanan, izdus };
}
const DUZLEM: Readonly<Record<Dil, ReturnType<typeof duzlemOf>>> = { tr: duzlemOf('tr'), en: duzlemOf('en') };

export function hesapla(g: Readonly<Record<string, number>>) {
  const kelime = Math.min(KUME.length - 1, Math.max(0, Math.round(g['kelime'] ?? VARSAYILAN.kelime)));
  const bi = Math.min(BENZETMELER.length - 1, Math.max(0, Math.round(g['benzetme'] ?? VARSAYILAN.benzetme)));
  const b = BENZETMELER[bi]!;
  const dil = (d: Dil) => {
    const ids = DUZLEM[d].ids;
    const k = ids[kelime]!;
    const komsular = enYakinlar(V[d], V[d][k]!, 3, [k]);
    const benz = benzetme(V[d], ids[b.a]!, ids[b.b]!, ids[b.c]!);
    const [kedi, kopek, sut] = UCGEN.map((u) => V[d][ids[u]!]!);
    return { k, komsular, benz, kk: kosinus(kedi!, kopek!), ks: kosinus(kedi!, sut!), ciftler: skipCiftleri(ORNEKLER[SKIP_CUMLE]![d]) };
  };
  return { kelime, bi, b, tr: dil('tr'), en: dil('en') };
}

type Hesap = ReturnType<typeof hesapla>;

const nokId = (dil: Dil, i: number) => `nokta-${dil}-${i}`;
const sayi2 = (v: number, dil: Dil) => sabitSayi(v, 2, dil);

// Kümenin noktaları: her dilde ayrı, grubun renginde. metin boşsa nokta etiketsizdir.
function noktalar(): StatePatch {
  const yama: Yama = {};
  for (const dil of DILLER) {
    for (const g of GRUPLAR) {
      for (let i = g.bas; i < g.son; i++) {
        const [x, y] = DUZLEM[dil].izdusum[i]!;
        yama[nokId(dil, i)] = { dil, x, y, renk: g.renk, metin: '' };
      }
    }
  }
  return yama;
}

// Grup adları: grubun üstünde ya da altında, ortasının hizasında.
function grupAdlari(): StatePatch {
  const yama: Yama = {};
  for (const dil of DILLER) {
    for (const g of GRUPLAR) {
      const p = DUZLEM[dil].izdusum.slice(g.bas, g.son);
      const x = p.reduce((t, q) => t + q[0], 0) / p.length;
      const y = g.yukari ? Math.max(...p.map((q) => q[1])) + 0.6 : Math.min(...p.map((q) => q[1])) - 0.6;
      yama[`yazi-grup-${dil}-${g.ad}`] = { dil, x, y, etiket: g.ad };
    }
  }
  return yama;
}

// Bütün kelime etiketlerini siler, kümenin dışındaki komşu noktalarını ve komşu çizgilerini kaldırır.
function etiketsiz(h: Hesap): StatePatch {
  const yama: Yama = {};
  for (const dil of DILLER) {
    for (let i = 0; i < KUME.length; i++) yama[nokId(dil, i)] = { metin: '' };
    h[dil].komsular.forEach((_, j) => {
      yama[`kesik-komsu-${dil}-${j}`] = null;
      if (!DUZLEM[dil].ids.includes(h[dil].komsular[j]!.i)) yama[`nokta-${dil}-k${j}`] = null;
    });
    yama[nokId(dil, h.kelime)] = { metin: '', renk: renkOf(h.kelime) };
  }
  return yama;
}

const renkOf = (i: number) => GRUPLAR.find((g) => i >= g.bas && i < g.son)!.renk;

// Komşuların adları grup adlarının yerine yazılır: grup adları bu adımda silinir, renkler grubu göstermeye devam eder.
function komsuAdimi(h: Hesap): StatePatch {
  const yama: Yama = {};
  for (const dil of DILLER) {
    for (const g of GRUPLAR) yama[`yazi-grup-${dil}-${g.ad}`] = null;
    const d = DUZLEM[dil];
    const [x0, y0] = d.izdusum[h.kelime]!;
    yama[nokId(dil, h.kelime)] = { metin: KUME[h.kelime]![dil], renk: 'murekkep' };
    h[dil].komsular.forEach((c, j) => {
      const metin = `${SOZLUK[dil][c.i]!} ${sayi2(c.benzerlik, dil)}`;
      const sira = d.ids.indexOf(c.i);
      const [x, y] = sira >= 0 ? d.izdusum[sira]! : d.izdus(c.i);
      if (sira >= 0) yama[nokId(dil, sira)] = { metin };
      else yama[`nokta-${dil}-k${j}`] = { dil, x, y, renk: 'toprak', metin };
      yama[`kesik-komsu-${dil}-${j}`] = { dil, x0, y0, x, y };
    });
  }
  return yama;
}

// Benzetme okları: önce b'den a'ya, sonra aynı fark c'den. İzdüşüm doğrusal olduğu için ikinci okun ucu c + a − b
// vektörünün düzlemdeki yeridir.
function benzetmeYamasi(h: Hesap, asama: 1 | 2 | 3): StatePatch {
  const yama: Yama = {};
  const { a, b, c } = h.b;
  for (const dil of DILLER) {
    const p = DUZLEM[dil].izdusum;
    const [pa, pb, pc] = [p[a]!, p[b]!, p[c]!];
    if (asama === 1) {
      yama[nokId(dil, a)] = { metin: KUME[a]![dil], renk: 'murekkep' };
      yama[nokId(dil, b)] = { metin: KUME[b]![dil], renk: 'murekkep' };
      yama[`ok-fark-${dil}`] = { dil, x0: pb[0], y0: pb[1], x: pa[0], y: pa[1], renk: 'murekkep' };
    }
    const uc = [pc[0] + pa[0] - pb[0], pc[1] + pa[1] - pb[1]] as const;
    if (asama === 2) {
      yama[nokId(dil, c)] = { metin: KUME[c]![dil], renk: 'murekkep' };
      yama[`ok-ekle-${dil}`] = { dil, x0: pc[0], y0: pc[1], x: uc[0], y: uc[1], renk: 'murekkep' };
    }
    if (asama === 3) {
      const s = h[dil].benz.komsular[0]!;
      const sira = DUZLEM[dil].ids.indexOf(s.i);
      const [x, y] = sira >= 0 ? p[sira]! : DUZLEM[dil].izdus(s.i);
      const metin = `${SOZLUK[dil][s.i]!} ${sayi2(s.benzerlik, dil)}`;
      if (sira >= 0) yama[nokId(dil, sira)] = { metin, renk: 'murekkep' };
      else yama[`nokta-${dil}-sonuc`] = { dil, x, y, renk: 'murekkep', metin };
      yama[`kesik-sonuc-${dil}`] = { dil, x0: uc[0], y0: uc[1], x, y };
    }
  }
  return yama;
}

function onehotYamasi(): StatePatch {
  const yama: Yama = {};
  UCGEN.forEach((u, i) => {
    const [x, y] = UCGEN_YER[i]!;
    yama[`nokta-onehot-${i}`] = { x, y, renk: 'murekkep', metinTr: KUME[u]!.tr, metinEn: KUME[u]!.en };
    const [x2, y2] = UCGEN_YER[(i + 1) % 3]!;
    yama[`kesik-onehot-${i}`] = { x0: x, y0: y, x: x2, y: y2 };
  });
  yama['yazi-esit'] = { x: 0, y: -2, etiket: 'esit' };
  return yama;
}

const ONEHOT_SIL: StatePatch = Object.fromEntries([
  ...UCGEN.flatMap((_, i) => [`nokta-onehot-${i}`, `kesik-onehot-${i}`]),
  'yazi-esit',
].map((id) => [id, null]));

// Skip-gram: üstte cümle, altında ortadaki kelimenin çiftleri, her satırda bir çift.
function skipYamasi(h: Hesap): StatePatch {
  const yama: Yama = {};
  for (const dil of DILLER) {
    const cumle = ORNEKLER[SKIP_CUMLE]![dil].filter((w) => w !== '.').join(' ');
    yama[`yazi-cumle-${dil}`] = { dil, x: -0.6, y: 2.3, metin: cumle };
    h[dil].ciftler
      .filter(([a]) => a === SKIP_ORTA[dil])
      .forEach(([a, b], j) => {
        yama[`yazi-cift-${dil}-${j}`] = { dil, x: -0.6, y: 1.3 - j * 0.75, metin: `${a} → ${b}` };
      });
  }
  return yama;
}

function skipSil(h: Hesap): StatePatch {
  const yama: Yama = {};
  for (const dil of DILLER) {
    yama[`yazi-cumle-${dil}`] = null;
    h[dil].ciftler.filter(([a]) => a === SKIP_ORTA[dil]).forEach((_, j) => (yama[`yazi-cift-${dil}-${j}`] = null));
  }
  return yama;
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const ortaCift = (d: Dil) => h[d].ciftler.filter(([a]) => a === SKIP_ORTA[d]).length;
  const deger = {
    kelime: h.kelime,
    benzetme: h.bi,
    boyut: BOYUT,
    pencere: PENCERE,
    kume: KUME.length,
    sozlukTr: SOZLUK.tr.length,
    sozlukEn: SOZLUK.en.length,
    aciklananTr: 100 * (DUZLEM.tr.aciklanan[0] + DUZLEM.tr.aciklanan[1]),
    aciklananEn: 100 * (DUZLEM.en.aciklanan[0] + DUZLEM.en.aciklanan[1]),
    ciftTr: h.tr.ciftler.length,
    ciftEn: h.en.ciftler.length,
    ortaTr: ortaCift('tr'),
    ortaEn: ortaCift('en'),
  };
  const hesap = {
    kkTr: h.tr.kk,
    kkEn: h.en.kk,
    ksTr: h.tr.ks,
    ksEn: h.en.ks,
    k1Tr: h.tr.komsular[0]!.benzerlik,
    k1En: h.en.komsular[0]!.benzerlik,
    k3Tr: h.tr.komsular[2]!.benzerlik,
    k3En: h.en.komsular[2]!.benzerlik,
    bTr: h.tr.benz.komsular[0]!.benzerlik,
    bEn: h.en.benz.komsular[0]!.benzerlik,
    b2Tr: h.tr.benz.komsular[1]!.benzerlik,
    b2En: h.en.benz.komsular[1]!.benzerlik,
  };
  const steps: Step[] = [
    { id: 'onehot', duration: 1000, patch: onehotYamasi() },
    { id: 'skipgram', duration: 1100, patch: { ...ONEHOT_SIL, ...skipYamasi(h) } },
    { id: 'duzlem', duration: 1200, patch: { ...skipSil(h), ...noktalar(), ...grupAdlari() } },
    { id: 'komsular', duration: 1100, patch: komsuAdimi(h) },
    { id: 'benzetme-fark', duration: 1100, patch: { ...etiketsiz(h), ...benzetmeYamasi(h, 1) } },
    { id: 'benzetme-ekle', duration: 1100, patch: benzetmeYamasi(h, 2) },
    { id: 'benzetme-sonuc', duration: 1100, patch: benzetmeYamasi(h, 3) },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'kelime-gommeleri',
  sira: 3,
  sahne: { tur: 'duzlem', duzlem: { xMin: -5, xMax: 4, yMin: -2.55, eksenler: false } },
  onKosul: ['diziler/tokenizasyon', 'matematik/nokta-carpim', 'etiketsiz/pca'],
  ilgili: ['diziler/rnn', 'diziler/self-attention'],
  girdiler: [
    { id: 'kelime', min: 0, max: KUME.length - 1, adim: 1, varsayilan: VARSAYILAN.kelime },
    { id: 'benzetme', min: 0, max: BENZETMELER.length - 1, adim: 1, varsayilan: VARSAYILAN.benzetme },
  ],
  uret,
  defter: {
    // Defter Türkçe vektörlerle çalışır: seçilen kelimenin üç komşusu ve benzetmenin sonucu, numaraları ve
    // benzerlikleriyle.
    hesapla: (g) => {
      const h = hesapla(g);
      const s = h.tr.benz.komsular[0]!;
      return [...h.tr.komsular.flatMap((c) => [c.i, c.benzerlik]), s.i, s.benzerlik];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'E = np.array(GOMME).reshape(-1, 16)',
        'n = np.linalg.norm(E, axis=1)',
        'B = E / n[:, None]',
        'k = SOZLUK.index(KUME[{kelime:t}])',
        'cos = B @ B[k]',
        'cos[k] = -np.inf',
        'en = np.argsort(-cos)[:3]',
        'print([SOZLUK[i] for i in en])',
        'print(cos[en])',
        '',
        'a, b, c = (SOZLUK.index(w)',
        '    for w in BENZETME[{benzetme:t}])',
        'h = B[a] - B[b] + B[c]',
        'cos = E @ h / (n * np.linalg.norm(h))',
        'cos[[a, b, c]] = -np.inf',
        'print(SOZLUK[cos.argmax()], cos.max())',
        '',
        'i = [SOZLUK.index(w) for w in KUME]',
        'M = E[i] - E[i].mean(0)',
        'C = M.T @ M / (len(M) - 1)',
        'd, U = np.linalg.eigh(C)',
        'P = M @ U[:, ::-1][:, :2]',
        'print(d[::-1][:2].sum() / d.sum())',
      ],
      isaret: {
        onehot: [3],
        skipgram: [3],
        duzlem: [20, 21, 22, 23, 24, 25],
        komsular: [4, 5, 6, 7, 8, 9, 10, 11],
        'benzetme-fark': [13, 14, 15],
        'benzetme-ekle': [15],
        'benzetme-sonuc': [16, 17, 18],
        ozet: [18],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn.functional as F',
        'from torch import nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'E = torch.tensor(GOMME).view(-1, 16)',
        'emb = nn.Embedding.from_pretrained(E)',
        'k = SOZLUK.index(KUME[{kelime:t}])',
        'v = emb(torch.tensor([k]))',
        'cos = F.cosine_similarity(',
        '    emb.weight, v, dim=1)',
        'cos[k] = -1',
        'deger, en = cos.topk(3)',
        'print([SOZLUK[i] for i in en])',
        'print(deger)',
        '',
        '# gensim ile eğitim, çıktı yok',
        'from gensim.models import Word2Vec',
        'm = Word2Vec(cumleler, sg=1,',
        '    vector_size=16, window=2,',
        '    negative=5, min_count=1)',
        'm.wv.most_similar(',
        "    positive=['kediler', 'köpek'],",
        "    negative=['kedi'], topn=3)",
      ],
      isaret: {
        onehot: [6, 7],
        skipgram: [18, 19, 20, 21],
        duzlem: [6, 7],
        komsular: [8, 9, 10, 11, 12, 13, 14, 15],
        'benzetme-fark': [22, 23, 24],
        'benzetme-ekle': [22, 23, 24],
        'benzetme-sonuc': [22, 23, 24],
        ozet: [7],
      },
    },
  },
});
