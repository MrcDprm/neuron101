import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { esikle, GRI, histogram, otsu } from '@/lib/goruntu.ts';
import { griAdres, histogramYamasi, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Eşikleme her pikseli tek bir sayıyla karşılaştırır: eşikten büyükse 255, değilse 0. Otsu bütün eşikleri dener ve
// iki sınıfın ortalamalarını birbirinden en çok ayıran, yani sınıflar arası varyansı en büyük yapan eşiği seçer.
// yontem 0 elle: önce kullanıcının eşiği, sonra Otsu'nunki. yontem 1 Otsu: doğrudan Otsu'nun eşiği.
const VARSAYILAN = { esik: 140, yontem: 0 } as const;

// Görüntü hiç değişmediği için histogram, Otsu ve gri resim bir kez hesaplanır.
const HISTOGRAM = histogram(GRI);
const OTSU = otsu(GRI);
const EN_BUYUK = Math.max(...OTSU.varyans);
const EGRI = OTSU.varyans.map((s) => s / EN_BUYUK);
const GRI_ADRES = griAdres(GRI);
const EN_KOYU = Math.min(...GRI.v);
const EN_ACIK = Math.max(...GRI.v);

// Eşik t iki sınıf kurar: koyu sınıf t ve altı, açık sınıf t'nin üstü. Boş sınıfın ortalaması yoktur.
function siniflar(t: number) {
  let [n1, t1, t2] = [0, 0, 0];
  HISTOGRAM.forEach((h, i) => {
    if (i <= t) [n1, t1] = [n1 + h, t1 + i * h];
    else t2 += i * h;
  });
  const n2 = GRI.v.length - n1;
  return { n1, n2, mu1: n1 ? t1 / n1 : null, mu2: n2 ? t2 / n2 : null, sb: OTSU.varyans[t]! };
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const esik = Math.min(255, Math.max(0, Math.round(g['esik'] ?? VARSAYILAN.esik)));
  const elle = Math.round(g['yontem'] ?? VARSAYILAN.yontem) === 0;
  const T = elle ? esik : OTSU.esik;
  return { esik, elle, T, otsu: OTSU.esik, sbOtsu: EN_BUYUK, sinif: siniflar(T), elleSinif: siniflar(esik), otsuSinif: siniflar(OTSU.esik) };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const s = h.sinif;
  const deger = { esik: h.esik, T: h.T, otsu: h.otsu, n1: s.n1, n2: s.n2, ustte: h.elleSinif.n2, altta: h.elleSinif.n1, otsuUst: h.otsuSinif.n2, otsuAlt: h.otsuSinif.n1, enKucuk: EN_KOYU, enBuyuk: EN_ACIK };
  const hesap = {
    mu1: s.mu1 ?? '–',
    mu2: s.mu2 ?? '–',
    sb: s.sb,
    sbOtsu: h.sbOtsu,
    sbElle: h.elleSinif.sb,
    oran: Math.round((100 * h.elleSinif.sb) / h.sbOtsu),
  };
  const hist = (ek: { esik?: number; cizgi?: readonly number[] }) => histogramYamasi('gri', HISTOGRAM, ek);
  const esikResmi = (t: number) => griAdres(esikle(GRI, t));
  const altYazi = (id: string, x: number, etiket: string) => yazi(id, x, etiket, 300);

  const giris: Step[] = [
    { id: 'goruntu', duration: 800, patch: { ...resim('gri', YER.sol, GRI_ADRES), ...yazi('gri', ORTA.sol, 'gri') } },
    { id: 'histogram', duration: 900, patch: { ...hist({}), ...yazi('histogram', ORTA.sag, 'histogram') } },
  ];
  const varyans: Step = {
    id: 'varyans',
    duration: 1000,
    patch: { ...hist({ cizgi: EGRI, ...(h.elle ? { esik: h.esik } : {}) }), ...altYazi('varyans', ORTA.sag, 'varyans') },
  };
  const otsuAdimi: Step = {
    id: 'otsu',
    duration: 1000,
    patch: {
      ...hist({ cizgi: EGRI, esik: h.otsu }),
      ...resim('gri', YER.sol, esikResmi(h.otsu)),
      ...yazi('gri', ORTA.sol, 'otsuBaslik'),
      ...altYazi('alt', ORTA.sol, 'otsuUst'),
      'yazi-varyans': null,
    },
  };
  const sinifAdimi: Step = { id: 'siniflar', duration: 900, patch: altYazi('siniflar', ORTA.sag, 'siniflar') };

  const steps: Step[] = h.elle
    ? [
        ...giris,
        { id: 'esik', duration: 900, patch: hist({ esik: h.esik }) },
        {
          id: 'ikili',
          duration: 900,
          patch: { ...resim('gri', YER.sol, esikResmi(h.esik)), ...yazi('gri', ORTA.sol, 'ikili'), ...altYazi('alt', ORTA.sol, 'ust') },
        },
        sinifAdimi,
        { ...varyans, patch: { ...varyans.patch, 'yazi-siniflar': null } },
        otsuAdimi,
        {
          id: 'karsilastir',
          duration: 1000,
          patch: {
            'histogram-gri': null,
            'yazi-histogram': null,
            ...resim('gri', YER.sol, esikResmi(h.esik)),
            ...yazi('gri', ORTA.sol, 'ikili'),
            ...altYazi('alt', ORTA.sol, 'elleVaryans'),
            ...resim('otsu', YER.sag, esikResmi(h.otsu)),
            ...yazi('otsu', ORTA.sag, 'otsuBaslik'),
            ...altYazi('otsuAlt', ORTA.sag, 'otsuVaryans'),
          },
        },
        { id: 'ozet', duration: 500 },
      ]
    : [...giris, varyans, otsuAdimi, sinifAdimi, { id: 'ozet', duration: 500 }];
  const bos = s.mu1 === null || s.mu2 === null;
  return { timeline: { initial: { deger, hesap }, steps }, ...(bos ? { uyari: 'tekSinif' } : {}) };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'esikleme',
  sira: 12,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/histogram'],
  ilgili: ['goruntu-isleme/morfoloji', 'goruntu-isleme/segmentasyon'],
  girdiler: [
    { id: 'esik', min: 0, max: 255, adim: 1, varsayilan: VARSAYILAN.esik },
    { id: 'yontem', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.yontem },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.otsu, h.sbOtsu, h.T, h.sinif.sb, h.sinif.n1, h.sinif.n2];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'g = np.array(GRI, np.uint8)',
        't = {esik:t}',
        'b = np.where(g > t, 255, 0)',
        'print((b == 255).sum())',
        '',
        'h = np.bincount(g, minlength=256)',
        'p = h / h.sum()',
        'q1 = np.cumsum(p)',
        'm1 = np.cumsum(np.arange(256) * p)',
        'mu = m1[-1]',
        'pay = (mu * q1 - m1) ** 2',
        'payda = q1 * (1 - q1)',
        'sb = np.divide(pay, payda,',
        '    out=np.zeros(256),',
        '    where=payda > 1e-7)',
        'otsu = int(sb.argmax())',
        'print(otsu, sb[otsu], sb[t])',
      ],
      isaret: {
        goruntu: [3],
        histogram: [8],
        esik: [4, 5],
        ikili: [5, 6],
        siniflar: [9, 10, 11, 12],
        varyans: [13, 14, 15, 16, 17],
        otsu: [18, 19],
        karsilastir: [19],
        ozet: [5, 18],
      },
    },
    kutuphane: {
      kutuphane: 'OpenCV',
      satirlar: [
        'import cv2',
        'import numpy as np',
        '',
        'g = np.array(GRI, np.uint8)',
        'g = g.reshape(64, 64)',
        't = {esik:t}',
        'tip = cv2.THRESH_BINARY',
        '_, b = cv2.threshold(g, t, 255, tip)',
        'print((b == 255).sum())',
        '',
        'otsu, b2 = cv2.threshold(',
        '    g, 0, 255, tip | cv2.THRESH_OTSU)',
        'print(otsu, (b2 == 255).sum())',
      ],
      isaret: {
        goruntu: [4, 5],
        histogram: [4],
        esik: [6, 8],
        ikili: [8, 9],
        siniflar: [11, 12],
        varyans: [11, 12],
        otsu: [11, 12, 13],
        karsilastir: [9, 13],
        ozet: [8, 12],
      },
    },
  },
});
