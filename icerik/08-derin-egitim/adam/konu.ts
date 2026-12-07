import type { Step } from '@root101/cekirdek';
import { haritada, inis, izCizgileri, iraksadiMi, kayipNoktalari, kayipOf, konumOf, logTabani, soldur, YONTEMLER, type Iz, type YontemAdi } from '@/lib/inis-yontemleri.ts';
import { konuTanimla, type Uretim, yamaBirlestir } from '@/lib/konu.ts';
import { VADI } from '@/lib/vadi.ts';

// Aynı vadide aynı öğrenme oranıyla dört iniş: gradyan inişi, momentum, RMSProp ve Adam. RMSProp her ağırlığın
// adımını o ağırlığın gradyan büyüklüğüne böler; Adam buna momentumu ve başlangıç düzeltmesini ekler.
export const ADIM = 40;
// Momentumun β'sı, Adam'ın β₁'iyle aynı.
export const MOMENTUM_BETA = 0.9;

// Her yöntemin haritadaki ve grafikteki rengi; öne çıkan yöntem dışındakiler son adımlarda soluklaşır.
const RENK: Readonly<Record<YontemAdi, string>> = { gd: 'murekkep', momentum: 'gol', rmsprop: 'pirinc', adam: 'rota' };
const SOLUK = 0.3;

export function hesapla(g: Readonly<Record<string, number>>) {
  const oran = g['oran'] ?? 0.25;
  const secilen: YontemAdi = YONTEMLER[Math.round(g['yontem'] ?? 4) - 1] ?? 'adam';
  const izler = Object.fromEntries(
    YONTEMLER.map((ad) => [ad, inis(ad, { oran, adimSayisi: ADIM, ...(ad === 'momentum' ? { beta: MOMENTUM_BETA } : {}) })]),
  ) as Record<YontemAdi, Iz>;
  return { oran, secilen, izler };
}

// Yayılım, Nokta arayüzünü sahne varlığına uyan düz bir nesneye çevirir.
const ajan = (iz: Iz, t: number) => ({ ...haritada(konumOf(iz, t)) });
const yaziY: Readonly<Record<YontemAdi, number>> = { gd: 224, momentum: 246, rmsprop: 268, adam: 290 };

// Bir yöntemin bütün izi, grafiği, topu ve lejant satırı.
const butunIz = (ad: YontemAdi, iz: Iz) =>
  yamaBirlestir(izCizgileri(iz, ad, 0, ADIM, { renk: RENK[ad] }), kayipNoktalari(iz, ad, 0, ADIM, { renk: RENK[ad] }), {
    [`ajan-${ad}`]: { ...ajan(iz, ADIM), renk: 'pirinc', opacity: 1 },
    [`yazi-${ad}`]: { x: 344, y: yaziY[ad], etiket: ad, renk: RENK[ad] },
  });

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const { oran, secilen, izler } = hesapla(girdi);
  const { gd, momentum, rmsprop, adam } = izler;
  const L = (iz: Iz) => kayipOf(iz, ADIM);
  const r1 = rmsprop.adimlar[0];
  const a1 = adam.adimlar[0];
  const rs = r1?.hafiza['s'] ?? { x: 0, y: 0 };
  const am = a1?.hafiza['m'] ?? { x: 0, y: 0 };
  const av = a1?.hafiza['v'] ?? { x: 0, y: 0 };

  const steps: Step[] = [
    { id: 'vadi', duration: 700 },
    { id: 'gd', duration: 1300, patch: yamaBirlestir(butunIz('gd', gd), { deger: { Lgd: L(gd), kalan: VADI.dip.x - konumOf(gd, ADIM).x } }) },
    { id: 'momentum', duration: 1300, patch: yamaBirlestir(butunIz('momentum', momentum), { deger: { Lm: L(momentum) } }) },
    {
      id: 'rmsprop-olcek',
      duration: 1300,
      patch: yamaBirlestir(izCizgileri(rmsprop, 'rmsprop', 0, 1, { renk: RENK.rmsprop }), kayipNoktalari(rmsprop, 'rmsprop', 0, 1, { renk: RENK.rmsprop }), {
        'ajan-rmsprop': { ...ajan(rmsprop, 1), renk: 'pirinc', vurgu: 1, opacity: 1 },
        'yazi-rmsprop': { x: 344, y: yaziY.rmsprop, etiket: 'rmsprop', renk: RENK.rmsprop },
        deger: { s1: rs.x, s2: rs.y, r1: r1?.adim.x ?? 0, r2: r1?.adim.y ?? 0 },
      }),
    },
    {
      id: 'rmsprop',
      duration: 1300,
      patch: yamaBirlestir(butunIz('rmsprop', rmsprop), { 'ajan-rmsprop': { vurgu: 0 }, deger: { Lr: L(rmsprop) } }),
    },
    {
      id: 'adam-duzeltme',
      duration: 1300,
      patch: yamaBirlestir(izCizgileri(adam, 'adam', 0, 1, { renk: RENK.adam }), kayipNoktalari(adam, 'adam', 0, 1, { renk: RENK.adam }), {
        'ajan-adam': { ...ajan(adam, 1), renk: 'pirinc', vurgu: 1, opacity: 1 },
        'yazi-adam': { x: 344, y: yaziY.adam, etiket: 'adam', renk: RENK.adam },
        deger: {
          m1: am.x,
          v1: av.x,
          // Düzeltme olmasaydı ilk adım: m / √v ile, (1 − βᵗ) bölmesi yapılmadan.
          duzsuz: (oran * Math.abs(am.x)) / Math.sqrt(av.x),
          ad1: Math.abs(a1?.adim.x ?? 0),
          ad2: Math.abs(a1?.adim.y ?? 0),
        },
      }),
    },
    { id: 'adam', duration: 1300, patch: yamaBirlestir(butunIz('adam', adam), { 'ajan-adam': { vurgu: 0 }, deger: { La: L(adam) } }) },
    {
      id: `secilen-${secilen}`,
      duration: 1000,
      patch: yamaBirlestir(
        ...YONTEMLER.filter((ad) => ad !== secilen).flatMap((ad) => [soldur(izler[ad], ad, SOLUK), { [`yazi-${ad}`]: { opacity: 0.55 } }]),
        { [`ajan-${secilen}`]: { vurgu: 1 } },
      ),
    },
    { id: 'ozet', duration: 500, patch: { [`ajan-${secilen}`]: { vurgu: 0 } } },
  ];

  // Oran 0,5'te gradyan inişinin w₂ yönündeki salınımı sönmez: her adım sapmayı 1 − 2bη = −1 ile çarpar.
  const uyari = YONTEMLER.some((ad) => iraksadiMi(izler[ad])) ? 'savrulma' : 1 - 2 * VADI.b * oran <= -1 ? 'sinir' : undefined;
  return {
    timeline: {
      initial: {
        yuzey: { ad: 'vadi' },
        dip: { opacity: 1 },
        // Her yöntemin topu başlangıçta saydam bekler, yöntemin izi çizilince görünür.
        ...Object.fromEntries(YONTEMLER.map((ad) => [`ajan-${ad}`, { ...ajan(gd, 0), renk: 'pirinc', opacity: ad === 'gd' ? 1 : 0 }])),
        grafik: { n: ADIM, alt: logTabani(Object.values(izler)), ust: 100, log: 1 },
        deger: { L0: gd.kayip0, g1: gd.adimlar[0]?.gradyan.x ?? 0, g2: gd.adimlar[0]?.gradyan.y ?? 0 },
        hesap: { oran, Lgd: L(gd), Lm: L(momentum), Lr: L(rmsprop), La: L(adam) },
      },
      steps,
    },
    ...(uyari ? { uyari } : {}),
  };
}

export default konuTanimla({
  unite: 'derin-egitim',
  slug: 'adam',
  sira: 4,
  sahne: { tur: 'yuzey', yuzeyler: ['vadi'] },
  onKosul: ['derin-egitim/momentum'],
  ilgili: ['derin-egitim/ogrenme-orani-plani', 'derin-egitim/batch-normalization'],
  girdiler: [
    { id: 'oran', min: 0.05, max: 0.5, adim: 0.05, varsayilan: 0.25 },
    { id: 'yontem', min: 1, max: 4, adim: 1, varsayilan: 4 },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const { izler } = hesapla(g);
      return YONTEMLER.flatMap((ad) => izler[ad].adimlar.flatMap((a) => [a.konum.x, a.konum.y, a.kayip]));
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'import math',
        '',
        'lr, T, eps = {oran}, 40, 1e-8',
        'r, b1, b2 = 0.9, 0.9, 0.999',
        '',
        'def gradyan(w):',
        '    return [0.2 * (w[0] - 3.5),',
        '            4.0 * (w[1] + 1.0)]',
        '',
        'def kok(a):',
        '    return math.sqrt(a) + eps',
        '',
        'def rmsprop(w, g, i, t, h):',
        '    s = h["s"]',
        '    s[i] = r * s[i] + (1 - r) * g * g',
        '    w[i] -= lr * g / kok(s[i])',
        '',
        'def adam(w, g, i, t, h):',
        '    m, v = h["m"], h["v"]',
        '    m[i] = b1 * m[i] + (1 - b1) * g',
        '    v[i] = (b2 * v[i]',
        '            + (1 - b2) * g * g)',
        '    mh = m[i] / (1 - b1 ** t)',
        '    vh = v[i] / (1 - b2 ** t)',
        '    w[i] -= lr * mh / kok(vh)',
        '',
        'def egit(adim):',
        '    w = [-4.0, 2.5]',
        '    h = {k: [0.0, 0.0] for k in "smv"}',
        '    for t in range(1, T + 1):',
        '        g = gradyan(w)',
        '        for i in range(2):',
        '            adim(w, g[i], i, t, h)',
        '    return w',
        '',
        'print("RMSProp:", egit(rmsprop))',
        'print("Adam:", egit(adam))',
      ],
      isaret: {
        vadi: [3, 6, 7, 8],
        gd: [6, 7, 8],
        momentum: [6, 7, 8],
        'rmsprop-olcek': [4, 13, 14, 15, 16],
        rmsprop: [27, 28, 29, 30, 31, 32, 33, 36],
        'adam-duzeltme': [18, 19, 20, 21, 22, 23, 24, 25],
        adam: [27, 28, 29, 30, 31, 32, 33, 37],
        'secilen-gd': [6, 7, 8],
        'secilen-momentum': [6, 7, 8],
        'secilen-rmsprop': [13, 14, 15, 16],
        'secilen-adam': [18, 19, 20, 21, 22, 23, 24, 25],
        ozet: [15, 16, 20, 21, 22, 23, 24, 25],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        '',
        'def kayip(w):',
        '    return (0.1 * (w[0] - 3.5) ** 2',
        '            + 2.0 * (w[1] + 1) ** 2)',
        '',
        'def egit(sinif, **ayar):',
        '    w = torch.tensor([-4.0, 2.5])',
        '    w.requires_grad_()',
        '    opt = sinif([w], lr={oran}, **ayar)',
        '    for t in range(40):',
        '        opt.zero_grad()',
        '        kayip(w).backward()',
        '        opt.step()',
        '    return kayip(w).item()',
        '',
        'o = torch.optim',
        'print(egit(o.SGD))',
        'print(egit(o.SGD, momentum=0.9))',
        'print(egit(o.RMSprop, alpha=0.9))',
        'print(egit(o.Adam))',
      ],
      isaret: {
        vadi: [3, 4, 5],
        gd: [18],
        momentum: [19],
        'rmsprop-olcek': [20],
        rmsprop: [20],
        'adam-duzeltme': [21],
        adam: [21],
        'secilen-gd': [18],
        'secilen-momentum': [19],
        'secilen-rmsprop': [20],
        'secilen-adam': [21],
        ozet: [10, 11, 12, 13, 14],
      },
    },
  },
});
