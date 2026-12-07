import type { Step } from '@root101/cekirdek';
import { haritada, inis, izCizgileri, kayipNoktalari, kayipOf, konumOf, logTabani, type Iz } from '@/lib/inis-yontemleri.ts';
import { konuTanimla, type Uretim, yamaBirlestir } from '@/lib/konu.ts';
import { VADI } from '@/lib/vadi.ts';

// Kayıp vadisinde aynı öğrenme oranıyla iki iniş: gradyan inişi ve momentum. Gradyan inişi dik yamaçlar arasında
// zikzak çizer ve yatık tabanda yavaş ilerler; momentum hız biriktirip taban boyunca hızlanır.
export const ADIM = 30;
// Zikzağın anlatıldığı ve momentumun ilk kez durulduğu adım.
const ARA = 8;

export function hesapla(g: Readonly<Record<string, number>>) {
  const oran = g['oran'] ?? 0.4;
  const beta = g['beta'] ?? 0.5;
  return {
    oran,
    beta,
    gd: inis('gd', { oran, adimSayisi: ADIM }),
    mom: inis('momentum', { oran, adimSayisi: ADIM, beta }),
  };
}

// Dik yönde gradyan inişinin her adımı w₂'deki sapmayı 1 − 2bη ile çarpar. Çarpan sıfırdan küçükse iz vadinin öbür
// yamacına atlar; tam −1 ise, yani η = 0,5'te, sapma hiç küçülmez.
export type GdGidisi = 'inis' | 'zikzak' | 'sinir';
export function gdGidisi(oran: number): GdGidisi {
  const carpan = 1 - 2 * VADI.b * oran;
  if (Math.abs(carpan + 1) < 1e-9) return 'sinir';
  return carpan < 0 ? 'zikzak' : 'inis';
}

// Sonuç: iki kayıptan biri ötekinin onda dokuzundan küçükse o yöntem önde; değilse ikisi aynı yere varmıştır.
// η = 0,5'te gradyan inişinin kaybı sönmeyen w₂ salınımından gelir; bu durum kendi metniyle anlatılır.
export function sonuc(gd: number, mom: number, gidis: GdGidisi = 'zikzak'): 'momentum' | 'sinir' | 'gd' | 'ayni' {
  if (mom < 0.9 * gd) return gidis === 'sinir' ? 'sinir' : 'momentum';
  if (gd < 0.9 * mom) return 'gd';
  return 'ayni';
}

// Yayılım, Nokta arayüzünü sahne varlığına uyan düz bir nesneye çevirir.
const ajan = (iz: Iz, t: number) => ({ ...haritada(konumOf(iz, t)) });
const GD = { renk: 'murekkep' } as const;
const MOM = { renk: 'rota' } as const;

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const { oran, beta, gd, mom } = hesapla(girdi);
  const ilk = gd.adimlar[0];
  const v = (t: number) => mom.adimlar[t - 1]?.hafiza['v'] ?? { x: 0, y: 0 };
  const Lgd = kayipOf(gd, ADIM);
  const Lm = kayipOf(mom, ADIM);
  const gidis = gdGidisi(oran);

  const steps: Step[] = [
    { id: 'vadi', duration: 700 },
    {
      id: 'egim',
      duration: 1000,
      patch: yamaBirlestir(izCizgileri(gd, 'gd', 0, 1, GD), kayipNoktalari(gd, 'gd', 1, 1, GD), {
        'ajan-gd': ajan(gd, 1),
        'yazi-gd': { x: 344, y: 226, etiket: 'gd', renk: GD.renk },
        'yazi-adim': { x: 344, y: 276, etiket: 'adim' },
        deger: { t: 1, L1: kayipOf(gd, 1) },
      }),
    },
    {
      id: { inis: 'dik-inis', zikzak: 'zikzak', sinir: 'zikzak-sonmez' }[gidis],
      duration: 1200,
      patch: yamaBirlestir(izCizgileri(gd, 'gd', 1, ARA, GD), kayipNoktalari(gd, 'gd', 2, ARA, GD), {
        'ajan-gd': ajan(gd, ARA),
        deger: { t: ARA, L8: kayipOf(gd, ARA) },
      }),
    },
    {
      id: gidis === 'sinir' ? 'gd-son-sinir' : 'gd-son',
      duration: 1200,
      patch: yamaBirlestir(izCizgileri(gd, 'gd', ARA, ADIM, GD), kayipNoktalari(gd, 'gd', ARA + 1, ADIM, GD), {
        'ajan-gd': ajan(gd, ADIM),
        deger: { t: ADIM, Lgd, kalan: VADI.dip.x - konumOf(gd, ADIM).x },
      }),
    },
    {
      id: 'hiz',
      duration: 1300,
      patch: yamaBirlestir(izCizgileri(mom, 'mom', 0, 3, MOM), kayipNoktalari(mom, 'mom', 0, 3, MOM), {
        'ajan-mom': { ...ajan(mom, 3), renk: 'pirinc', vurgu: 1 },
        'yazi-mom': { x: 344, y: 248, etiket: 'momentum', renk: MOM.renk },
        deger: { t: 3, v1a: v(1).x, v1b: v(2).x, v1c: v(3).x, v2a: v(1).y, v2b: v(2).y, v2c: v(3).y },
      }),
    },
    {
      id: 'mom-ilk',
      duration: 1200,
      patch: yamaBirlestir(izCizgileri(mom, 'mom', 3, ARA, MOM), kayipNoktalari(mom, 'mom', 4, ARA, MOM), {
        'ajan-mom': { ...ajan(mom, ARA), vurgu: 0 },
        deger: { t: ARA, Lm8: kayipOf(mom, ARA), Lg8: kayipOf(gd, ARA) },
      }),
    },
    {
      id: 'mom-son',
      duration: 1200,
      patch: yamaBirlestir(izCizgileri(mom, 'mom', ARA, ADIM, MOM), kayipNoktalari(mom, 'mom', ARA + 1, ADIM, MOM), {
        'ajan-mom': ajan(mom, ADIM),
        deger: { t: ADIM, Lm, kalanM: VADI.dip.x - konumOf(mom, ADIM).x },
      }),
    },
    { id: `sonuc-${sonuc(Lgd, Lm, gidis)}`, duration: 900, patch: { deger: { Lgd, Lm, kat: Lm > 0 ? Lgd / Lm : 0 } } },
    { id: 'ozet', duration: 500 },
  ];

  const uyari = gidis === 'sinir' ? 'sinir' : beta >= 0.9 ? 'salinim' : undefined;
  return {
    timeline: {
      initial: {
        yuzey: { ad: 'vadi' },
        dip: { opacity: 1 },
        'ajan-gd': { ...ajan(gd, 0), renk: 'pirinc' },
        grafik: { n: ADIM, alt: logTabani([gd, mom]), ust: 100, log: 1 },
        ...kayipNoktalari(gd, 'gd', 0, 0, GD),
        deger: { t: 0, L0: gd.kayip0, g1: ilk?.gradyan.x ?? 0, g2: ilk?.gradyan.y ?? 0, a1: ilk?.adim.x ?? 0, a2: ilk?.adim.y ?? 0 },
        hesap: { oran, beta, Lgd, Lm, a: VADI.a, b: VADI.b },
      },
      steps,
    },
    ...(uyari ? { uyari } : {}),
  };
}

export default konuTanimla({
  unite: 'derin-egitim',
  slug: 'momentum',
  sira: 3,
  sahne: { tur: 'yuzey', yuzeyler: ['vadi'] },
  onKosul: ['ornekten-ogrenmek/gradyan-inisi', 'ornekten-ogrenmek/ogrenme-orani'],
  ilgili: ['derin-egitim/adam', 'derin-egitim/ogrenme-orani-plani'],
  girdiler: [
    { id: 'oran', min: 0.05, max: 0.5, adim: 0.05, varsayilan: 0.4 },
    { id: 'beta', min: 0.1, max: 0.95, adim: 0.05, varsayilan: 0.5 },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      const iz = (z: Iz) => z.adimlar.flatMap((a) => [a.konum.x, a.konum.y, a.kayip]);
      return [...iz(h.gd), ...iz(h.mom)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'a, b = 0.1, 2.0',
        'c1, c2 = 3.5, -1.0',
        'lr, beta = {oran}, {beta}',
        '',
        'def kayip(w1, w2):',
        '    return (a * (w1 - c1) ** 2',
        '            + b * (w2 - c2) ** 2)',
        '',
        'def gradyan(w1, w2):',
        '    return (2 * a * (w1 - c1),',
        '            2 * b * (w2 - c2))',
        '',
        'def egit(beta):',
        '    w1, w2 = -4.0, 2.5',
        '    v1, v2 = 0.0, 0.0',
        '    for t in range(30):',
        '        g1, g2 = gradyan(w1, w2)',
        '        v1 = beta * v1 + g1',
        '        v2 = beta * v2 + g2',
        '        w1 = w1 - lr * v1',
        '        w2 = w2 - lr * v2',
        '    return kayip(w1, w2)',
        '',
        'print("GD:", egit(0.0))',
        'print("momentum:", egit(beta))',
      ],
      isaret: {
        vadi: [1, 2, 5, 6, 7],
        egim: [9, 10, 11, 17, 20, 21],
        zikzak: [16, 17, 20, 21],
        'dik-inis': [16, 17, 20, 21],
        'zikzak-sonmez': [16, 17, 20, 21],
        'gd-son': [22, 24],
        'gd-son-sinir': [22, 24],
        hiz: [15, 18, 19, 20, 21],
        'mom-ilk': [16, 17, 18, 19, 20, 21],
        'mom-son': [22, 25],
        'sonuc-momentum': [24, 25],
        'sonuc-sinir': [24, 25],
        'sonuc-gd': [24, 25],
        'sonuc-ayni': [24, 25],
        ozet: [18, 19, 20, 21],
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
        'def egit(beta):',
        '    w = torch.tensor([-4.0, 2.5])',
        '    w.requires_grad_()',
        '    opt = torch.optim.SGD(',
        '        [w], lr={oran}, momentum=beta)',
        '    for t in range(30):',
        '        opt.zero_grad()',
        '        kayip(w).backward()',
        '        opt.step()',
        '    return kayip(w).item()',
        '',
        'print("GD:", egit(0.0))',
        'print("momentum:", egit({beta}))',
      ],
      isaret: {
        vadi: [3, 4, 5],
        egim: [14, 15],
        zikzak: [12, 13, 14, 15],
        'dik-inis': [12, 13, 14, 15],
        'zikzak-sonmez': [12, 13, 14, 15],
        'gd-son': [16, 18],
        'gd-son-sinir': [16, 18],
        hiz: [10, 11],
        'mom-ilk': [12, 13, 14, 15],
        'mom-son': [16, 19],
        'sonuc-momentum': [18, 19],
        'sonuc-sinir': [18, 19],
        'sonuc-gd': [18, 19],
        'sonuc-ayni': [18, 19],
        ozet: [10, 11],
      },
    },
  },
});
