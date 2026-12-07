import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { esitlemeTablosu, GRI, histogram, N, soldur, tabloUygula, type Resim } from '@/lib/goruntu.ts';
import { aktarimYamasi, AKTARIM, griAdres, HISTOGRAM, histogramYamasi, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Histogram her gri düzeyde kaç piksel olduğunu sayar. Görüntünün kontrastı önce bilerek düşürülür: her piksel orta
// griye oran kadar yaklaşır ve histogram dar bir banda sıkışır. Eşitleme birikimli dağılımı 0-255'e yayan bir
// tablodur, OpenCV'nin equalizeHist'iyle birebir aynı.
const VARSAYILAN = { oran: 0.4 } as const;
const YARI = (N * N) / 2;

// Önce ve sonra histogramları üst üste: ikisi aynı tavana göre çizilir ki boyları karşılaştırılabilsin.
const UST = { x: HISTOGRAM.x, y: 60, w: HISTOGRAM.w, h: 84 } as const;
const ALT = { x: HISTOGRAM.x, y: 180, w: HISTOGRAM.w, h: 84 } as const;
const ORTA_SAG = HISTOGRAM.x + HISTOGRAM.w / 2;
const EKSEN_Y = HISTOGRAM.y + HISTOGRAM.h + 18;

const birikimli = (h: readonly number[]) => {
  let t = 0;
  return h.map((s) => (t += s));
};
// Birikimli sayı yarıyı ilk geçtiği düzey: piksellerin yarısı bu düzeyde ya da altında.
const ortanca = (C: readonly number[]) => C.findIndex((c) => c >= YARI);
// Nüfus standart sapması, toplamlar soldan sağa: defterdeki saf Python hesabıyla aynı sırada.
function sapma(r: Resim): number {
  let t = 0;
  for (const x of r.v) t += x;
  const ort = t / r.v.length;
  let k = 0;
  for (const x of r.v) k += (x - ort) * (x - ort);
  return Math.sqrt(k / r.v.length);
}

export function hesapla(g: Readonly<Record<string, number>>) {
  // Kaydırıcının 0,1 adımları kayan noktada birikir; oran bir ondalığa yuvarlanır.
  const oran = Math.min(1, Math.max(0.1, Math.round((g['oran'] ?? VARSAYILAN.oran) * 10) / 10));
  const soluk = soldur(GRI, oran);
  const hs = histogram(soluk);
  const Cs = birikimli(hs);
  const tablo = esitlemeTablosu(soluk);
  const esit = tabloUygula(soluk, tablo);
  const he = histogram(esit);
  const Ce = birikimli(he);
  const ho = histogram(GRI);
  const tepe = ho.indexOf(Math.max(...ho));
  const medyan = ortanca(Cs);
  return {
    oran,
    soluk,
    esit,
    tablo,
    ho,
    hs,
    he,
    Cs,
    Ce,
    tepe,
    tepeSayi: ho[tepe]!,
    enKucuk: Math.min(...soluk.v),
    enBuyuk: Math.max(...soluk.v),
    doluKutu: hs.filter((s) => s > 0).length,
    medyan,
    medyanCikti: tablo[medyan]!,
    esitMin: Math.min(...esit.v),
    esitMax: Math.max(...esit.v),
    doluSonra: he.filter((s) => s > 0).length,
    medyanSonra: ortanca(Ce),
    sOzgun: sapma(GRI),
    sSoluk: sapma(soluk),
    sEsit: sapma(esit),
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const deger = {
    oran: h.oran,
    tepe: h.tepe,
    tepeSayi: h.tepeSayi,
    ozgunMin: Math.min(...GRI.v),
    ozgunMax: Math.max(...GRI.v),
    enKucuk: h.enKucuk,
    enBuyuk: h.enBuyuk,
    doluKutu: h.doluKutu,
    medyan: h.medyan,
    medyanCikti: h.medyanCikti,
    esitMin: h.esitMin,
    esitMax: h.esitMax,
    doluSonra: h.doluSonra,
    medyanSonra: h.medyanSonra,
    sOzgun: h.sOzgun,
    sSoluk: h.sSoluk,
    sEsit: h.sEsit,
  };
  const cdf = (C: readonly number[]) => C.map((c) => c / (N * N));
  const tavan = Math.max(...h.hs, ...h.he);
  const eksen = { ...yazi('eksen0', HISTOGRAM.x + 6, '0', EKSEN_Y), ...yazi('eksen255', HISTOGRAM.x + HISTOGRAM.w - 14, '255', EKSEN_Y) };
  const eksenSil = { 'yazi-eksen0': null, 'yazi-eksen255': null };
  const steps: Step[] = [
    {
      id: 'histogram',
      duration: 900,
      patch: {
        ...resim('sol', YER.sol, griAdres(GRI)),
        ...yazi('sol', ORTA.sol, 'ozgun'),
        ...histogramYamasi('tek', h.ho),
        ...yazi('sag', ORTA_SAG, 'histogram'),
        ...eksen,
      },
    },
    {
      id: 'soldur',
      duration: 900,
      patch: { ...resim('sol', YER.sol, griAdres(h.soluk)), ...yazi('sol', ORTA.sol, 'soluk'), ...histogramYamasi('tek', h.hs) },
    },
    { id: 'birikimli', duration: 900, patch: histogramYamasi('tek', h.hs, { cizgi: cdf(h.Cs) }) },
    {
      id: 'tablo',
      duration: 1000,
      patch: {
        'histogram-tek': null,
        ...eksenSil,
        ...aktarimYamasi(h.tablo),
        ...yazi('sag', AKTARIM.x + AKTARIM.w / 2, 'tablo'),
        ...yazi('uclar', AKTARIM.x + AKTARIM.w / 2, 'uclar', AKTARIM.y + AKTARIM.h + 26),
      },
    },
    {
      id: 'esitle',
      duration: 1000,
      patch: {
        aktarim: null,
        'yazi-uclar': null,
        ...resim('sol', YER.sol, griAdres(h.esit)),
        ...yazi('sol', ORTA.sol, 'esit'),
        ...histogramYamasi('once', h.hs, { yer: UST, tavan }),
        ...histogramYamasi('sonra', h.he, { yer: ALT, tavan }),
        ...yazi('sag', ORTA_SAG, 'once'),
        ...yazi('sonra', ORTA_SAG, 'sonra', ALT.y - 12),
      },
    },
    {
      id: 'duz',
      duration: 900,
      patch: { ...histogramYamasi('once', h.hs, { yer: UST, tavan, cizgi: cdf(h.Cs) }), ...histogramYamasi('sonra', h.he, { yer: ALT, tavan, cizgi: cdf(h.Ce) }) },
    },
    {
      id: 'karsilastir',
      duration: 1000,
      patch: {
        'histogram-once': null,
        'histogram-sonra': null,
        'yazi-sonra': null,
        ...resim('sol', YER.sol, griAdres(GRI)),
        ...yazi('sol', ORTA.sol, 'ozgun'),
        ...resim('sag', YER.sag, griAdres(h.esit)),
        ...yazi('sag', ORTA.sag, 'esit'),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap: {} }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'histogram',
  sira: 6,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/nokta-islemleri'],
  ilgili: ['goruntu-isleme/esikleme', 'matematik/dagilimlar'],
  girdiler: [{ id: 'oran', min: 0.1, max: 1, adim: 0.1, varsayilan: VARSAYILAN.oran }],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.enKucuk, h.enBuyuk, h.doluKutu, h.medyan, h.medyanCikti, h.esitMin, h.esitMax, h.doluSonra, h.medyanSonra, h.sSoluk, h.sEsit];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'g = np.array(GRI, np.float64)',
        's = 128 + (g - 128) * {oran}',
        's = np.round(s).clip(0, 255)',
        's = s.astype(np.int64)',
        'h = np.bincount(s, minlength=256)',
        'C = np.cumsum(h)',
        'a = np.flatnonzero(h)[0]',
        '# OpenCV ölçeği float32 tutar',
        'k = np.float32(255 / (s.size - C[a]))',
        'T = (C - C[a]).astype(np.float32)',
        'T = np.round(T * k).clip(0, 255)',
        'e = T[s].astype(np.uint8)',
        'print(s.min(), s.max(), e.min())',
        'print(np.searchsorted(C, 2048))',
      ],
      isaret: {
        histogram: [7],
        soldur: [4, 5, 6, 15],
        birikimli: [8, 16],
        tablo: [9, 10, 11, 12, 13],
        esitle: [14, 15],
        duz: [14],
        karsilastir: [14],
        ozet: [8, 13, 14],
      },
    },
    kutuphane: {
      kutuphane: 'OpenCV',
      satirlar: [
        'import cv2',
        'import numpy as np',
        '',
        'g = np.array(GRI, np.float64)',
        'g = g.reshape(64, 64)',
        's = 128 + (g - 128) * {oran}',
        's = np.clip(np.round(s), 0, 255)',
        's = s.astype(np.uint8)',
        'h = cv2.calcHist([s], [0], None,',
        '                 [256], [0, 256])',
        'e = cv2.equalizeHist(s)',
        'print(s.min(), s.max(), s.std())',
        'print(e.min(), e.max(), e.std())',
      ],
      isaret: {
        histogram: [9, 10],
        soldur: [6, 7, 8, 12],
        birikimli: [9, 10],
        tablo: [11],
        esitle: [11, 13],
        duz: [11],
        karsilastir: [12, 13],
        ozet: [11],
      },
    },
  },
});
