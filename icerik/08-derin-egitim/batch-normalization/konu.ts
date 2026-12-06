import type { StatePatch, Step } from '@root101/cekirdek';
import { BN_GUNLER, batchNorm, sutunIstatistigi } from '@/lib/derin-ag.ts';
import { konuTanimla, type Uretim, yamaBirlestir } from '@/lib/konu.ts';

// Dondurmacının sekiz gününden dört günlük bir batch; sütunlar sıcaklık ve satış. Her sütun batch'in kendi ortalaması
// ve sapmasıyla normalleştirilir, sonra öğrenilen γ ile çarpılıp β kadar kaydırılır. Tahminde batch'in değil eğitim
// boyunca biriken istatistik kullanılır; burada onun yerine sekiz günün tamamınınki.
export function hesapla(g: Readonly<Record<string, number>>) {
  const batch = Math.round(g['batch'] ?? 1);
  const gamma = [g['gamma1'] ?? 2, g['gamma2'] ?? 1];
  const beta = [g['beta1'] ?? 1, g['beta2'] ?? 0];
  const X = BN_GUNLER.slice(4 * (batch - 1), 4 * batch);
  return {
    batch,
    gamma,
    beta,
    X,
    egitim: batchNorm(X, gamma, beta),
    cikarim: batchNorm(X, gamma, beta, sutunIstatistigi(BN_GUNLER)),
  };
}

// Üç sütun: solda 4 × 2, ortada üst üste iki 1 × 2, sağda 4 × 2. Hücreler −1,3 gibi dört karakterli sayılar için
// geniş; kutular arasında ve kenarlarda eşit boşluk kalır.
const HUCRE_GENISLIK = 64;
const SOL = 30;
const ORTA = 216;
const SAG = 402;
const UST = 86;
const ALT = 200;
const IFADE = { x: 26, y: 306 } as const;

type Tablo = readonly (readonly number[])[];

// Bir matris: ad, etiketlerdeki adıdır; basamak verilirse hücreler o kadar ondalıkla yazılır.
function matris(ad: string, degerler: Tablo, x: number, y: number, basamak?: number): Record<string, number | string> {
  const e: Record<string, number | string> = { ad, satir: degerler.length, sutun: degerler[0]?.length ?? 0, x, y, hucreGenislik: HUCRE_GENISLIK };
  if (basamak !== undefined) e['basamak'] = basamak;
  degerler.forEach((satir, i) => {
    satir.forEach((v, j) => {
      e[`v${i}${j}`] = v;
    });
  });
  return e;
}

type Vurgu = Record<string, number | string>;
const hucre = (matris: string, i: number, j: number): Vurgu => ({ matris, tip: 'hucre', i, j });
const sutun = (matris: string, j: number): Vurgu => ({ matris, tip: 'sutun', i: 0, j });
const satir = (matris: string, i: number): Vurgu => ({ matris, tip: 'satir', i, j: 0 });
// En çok dört vurgu; verilmeyenler sahneden kalkar.
const vurgular = (...v: Vurgu[]): StatePatch => Object.fromEntries(['a', 'b', 'c', 'd'].map((k, n) => [`vurgu-${k}`, v[n] ?? null]));
const ifade = (metin: string): StatePatch => ({ toplam: { metin, ...IFADE } });

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const { X, egitim, cikarim, gamma, beta } = h;
  const satirOf = (v: readonly number[]): Tablo => [v];
  const ilk = 4 * (h.batch - 1) + 1;
  const sicaklik = (i: number) => X[i]?.[0] ?? 0;
  const deger = { b: h.batch };
  const hesap = {
    ilk,
    son: ilk + 3,
    a1: sicaklik(0),
    a2: sicaklik(1),
    a3: sicaklik(2),
    a4: sicaklik(3),
    mu1: egitim.ort[0] ?? 0,
    mu2: egitim.ort[1] ?? 0,
    var1: egitim.varyans[0] ?? 0,
    s1: egitim.sapma[0] ?? 0,
    s2: egitim.sapma[1] ?? 0,
    xh11: egitim.xhat[0]?.[0] ?? 0,
    gam1: gamma[0] ?? 1,
    gam2: gamma[1] ?? 1,
    bet1: beta[0] ?? 0,
    bet2: beta[1] ?? 0,
    y11: egitim.y[0]?.[0] ?? 0,
    mut1: cikarim.ort[0] ?? 0,
    st1: cikarim.sapma[0] ?? 0,
    yt11: cikarim.y[0]?.[0] ?? 0,
  };
  const steps: Step[] = [
    { id: 'batch', duration: 700, patch: { 'matris-X': matris('X', X, SOL, UST) } },
    {
      id: 'ortalama',
      duration: 900,
      patch: yamaBirlestir(
        { 'matris-mu': matris('mu', satirOf(egitim.ort), ORTA, UST, 1) },
        vurgular(sutun('X', 0), hucre('mu', 0, 0)),
        ifade('μ = (x₁ + x₂ + x₃ + x₄) / 4'),
      ),
    },
    {
      id: 'sapma',
      duration: 900,
      patch: yamaBirlestir(
        { 'matris-sigma': matris('sigma', satirOf(egitim.sapma), ORTA, ALT, 1) },
        vurgular(sutun('X', 0), hucre('sigma', 0, 0)),
        ifade('σ = √(Σ(x − μ)² / 4 + ε)'),
      ),
    },
    {
      id: 'normallestir',
      duration: 1000,
      patch: yamaBirlestir(
        { 'matris-Xhat': matris('Xhat', egitim.xhat, SAG, UST, 1) },
        vurgular(hucre('X', 0, 0), hucre('mu', 0, 0), hucre('sigma', 0, 0), hucre('Xhat', 0, 0)),
        ifade('x̂ = (x − μ) / σ'),
      ),
    },
    {
      // X̂ sola kayar; ortada μ ve σ'nın yerini öğrenilen γ ve β alır.
      id: 'parametreler',
      duration: 1000,
      patch: yamaBirlestir(
        { 'matris-X': null, 'matris-mu': null, 'matris-sigma': null, 'matris-Xhat': { x: SOL }, toplam: null },
        { 'matris-gamma': matris('gamma', satirOf(gamma), ORTA, UST, 1), 'matris-beta': matris('beta', satirOf(beta), ORTA, ALT, 1) },
        vurgular(sutun('Xhat', 0), hucre('gamma', 0, 0), hucre('beta', 0, 0)),
      ),
    },
    {
      id: 'olcekle',
      duration: 1000,
      patch: yamaBirlestir(
        { 'matris-Y': matris('Y', egitim.y, SAG, UST, 1) },
        vurgular(hucre('Xhat', 0, 0), hucre('gamma', 0, 0), hucre('beta', 0, 0), hucre('Y', 0, 0)),
        ifade('y = γ · x̂ + β'),
      ),
    },
    {
      // Tahminde batch'in değil sekiz günün istatistiği: aynı dört gün başka bir Y verir.
      id: 'cikarim',
      duration: 1000,
      patch: yamaBirlestir(
        { 'matris-Xhat': null, 'matris-gamma': null, 'matris-beta': null },
        {
          'matris-X': matris('X', X, SOL, UST),
          'matris-mu': matris('mu', satirOf(cikarim.ort), ORTA, UST, 1),
          'matris-sigma': matris('sigma', satirOf(cikarim.sapma), ORTA, ALT, 1),
          'matris-Y': matris('Y', cikarim.y, SAG, UST, 1),
        },
        vurgular(satir('mu', 0), satir('sigma', 0), hucre('Y', 0, 0)),
        ifade('y = γ · (x − μ) / σ + β'),
      ),
    },
    { id: 'ozet', duration: 500, patch: yamaBirlestir(vurgular(), { toplam: null }) },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'derin-egitim',
  slug: 'batch-normalization',
  sira: 8,
  sahne: { tur: 'tezgah' },
  onKosul: ['derin-egitim/baslangic-agirliklari', 'etiketsiz/pca'],
  ilgili: ['derin-egitim/dropout', 'derin-egitim/kaybolan-gradyan'],
  girdiler: [
    { id: 'batch', min: 1, max: 2, adim: 1, varsayilan: 1 },
    { id: 'gamma1', min: 0.5, max: 3, adim: 0.5, varsayilan: 2 },
    { id: 'beta1', min: -3, max: 3, adim: 0.5, varsayilan: 1 },
    { id: 'gamma2', min: 0.5, max: 3, adim: 0.5, varsayilan: 1 },
    { id: 'beta2', min: -3, max: 3, adim: 0.5, varsayilan: 0 },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const { egitim, cikarim } = hesapla(g);
      return [...egitim.ort, ...egitim.sapma, ...egitim.xhat.flat(), ...egitim.y.flat(), ...cikarim.ort, ...cikarim.sapma, ...cikarim.y.flat()];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'import math',
        '',
        'gunler = [[12, 25], [15, 26],',
        '          [18, 35], [20, 33],',
        '          [23, 42], [26, 48],',
        '          [29, 48], [32, 56]]',
        'b = {batch:t}',
        'X = gunler[4 * (b - 1):4 * b]',
        'gamma = [{gamma1}, {gamma2}]',
        'beta = [{beta1}, {beta2}]',
        'eps = 1e-5',
        '',
        'def istatistik(V):',
        '    m = len(V)',
        '    mu = [sum(r[j] for r in V) / m',
        '          for j in range(2)]',
        '    var = [sum((r[j] - mu[j]) ** 2',
        '               for r in V) / m',
        '           for j in range(2)]',
        '    return mu, var',
        '',
        'def bn(V, mu, var):',
        '    s = [math.sqrt(v + eps)',
        '         for v in var]',
        '    xh = [[(r[j] - mu[j]) / s[j]',
        '           for j in range(2)]',
        '          for r in V]',
        '    y = [[gamma[j] * a + beta[j]',
        '          for j, a in enumerate(r)]',
        '         for r in xh]',
        '    return s, xh, y',
        '',
        'mu, var = istatistik(X)',
        's, xh, y = bn(X, mu, var)',
        'print(mu, s)',
        'print("eğitim:", y)',
        '',
        'mu_t, var_t = istatistik(gunler)',
        's_t, xh_t, y_t = bn(X, mu_t, var_t)',
        'print("çıkarım:", y_t)',
      ],
      isaret: {
        batch: [3, 4, 5, 6, 7, 8],
        ortalama: [14, 15, 16, 33, 35],
        sapma: [17, 18, 19, 23, 24, 35],
        normallestir: [25, 26, 27, 34],
        parametreler: [9, 10],
        olcekle: [28, 29, 30, 36],
        cikarim: [38, 39, 40],
        ozet: [22, 23, 24, 25, 26, 27, 28, 29, 30, 31],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torch import nn, tensor',
        '# gunler: sekiz gün, b: 1 ya da 2',
        '',
        'bn = nn.BatchNorm1d(2, eps=1e-5)',
        'with torch.no_grad():',
        '    bn.weight[:] = tensor([{gamma1}, {gamma2}])',
        '    bn.bias[:] = tensor([{beta1}, {beta2}])',
        '',
        'T = tensor(gunler, dtype=torch.float)',
        'X = T[4 * (b - 1):4 * b]',
        'bn.train()',
        'print(bn(X))',
        '',
        '# eğitimde bunlar adım adım birikir',
        'bn.running_mean[:] = T.mean(0)',
        'v = T.var(0, correction=0)',
        'bn.running_var[:] = v',
        'bn.eval()',
        'print(bn(X))',
      ],
      isaret: {
        batch: [3, 10, 11],
        ortalama: [12, 13],
        sapma: [5, 12, 13],
        normallestir: [12, 13],
        parametreler: [6, 7, 8],
        olcekle: [7, 8, 13],
        cikarim: [15, 16, 17, 18, 19, 20],
        ozet: [5, 12, 19],
      },
    },
  },
});
