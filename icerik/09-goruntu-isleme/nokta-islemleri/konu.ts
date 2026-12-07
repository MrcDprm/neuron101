import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { bolge, gamaTablo, germeTablo, GRI, N, negatifTablo, tabloUygula } from '@/lib/goruntu.ts';
import { AKTARIM, aktarimYamasi, buyutec, BUYUTEC, griAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Nokta işlemi: her piksel yalnızca kendi değerine göre değişir, komşularına bakılmaz. Bu yüzden işlem 256 elemanlı
// bir tablodur: çıktı = T[girdi]. OpenCV'de cv2.LUT. Üç işlem: negatif, gama ve kontrast germe. Germede görüntünün en
// koyu pikseli 0'a, en açık pikseli 255'e gider.
const VARSAYILAN = { islem: 1, gama: 2 } as const;
// Büyütecin baktığı yer: yeşil topun sol kenarı, gökyüzüyle top yan yana.
const BAK = { satir: 20, sutun: 22 } as const;
const ISLEMLER = ['negatif', 'gama', 'germe'] as const;
const ENKUCUK = Math.min(...GRI.v);
const ENBUYUK = Math.max(...GRI.v);
const KOSEGEN = Array.from({ length: 256 }, (_, i) => i);
const izgaraX = BUYUTEC.x + (7 * BUYUTEC.h) / 2;
const aktarimX = AKTARIM.x + AKTARIM.w / 2;

const toplam = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);

export function hesapla(g: Readonly<Record<string, number>>) {
  const islem = Math.min(2, Math.max(0, Math.round(g['islem'] ?? VARSAYILAN.islem)));
  const gama = Math.min(3, Math.max(0.2, g['gama'] ?? VARSAYILAN.gama));
  const tablo = islem === 0 ? negatifTablo() : islem === 1 ? gamaTablo(gama) : germeTablo(ENKUCUK, ENBUYUK);
  const sonuc = tabloUygula(GRI, tablo);
  const x = GRI.v[BAK.satir * N + BAK.sutun]!;
  return { islem, gama, tablo, sonuc, x, tx: tablo[x]!, a: Math.min(...sonuc.v), b: Math.max(...sonuc.v) };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const deger = { islem: h.islem, gama: h.gama, x: h.x, tx: h.tx, enKucuk: ENKUCUK, enBuyuk: ENBUYUK, a: h.a, b: h.b };
  const hesap = { t0: h.tablo[0]!, t128: h.tablo[128]!, t255: h.tablo[255]! };
  const ad = ISLEMLER[h.islem]!;
  const steps: Step[] = [
    { id: 'goruntu', duration: 800, patch: { ...resim('sol', YER.sol, griAdres(GRI)), ...yazi('sol', ORTA.sol, 'ozgun') } },
    {
      id: 'kosegen',
      duration: 900,
      patch: { ...aktarimYamasi(KOSEGEN), ...yazi('sag', aktarimX, 'kosegen'), ...yazi('eksen', aktarimX, 'eksen', 254) },
    },
    { id: 'egri', duration: 1000, patch: { ...aktarimYamasi(h.tablo), ...yazi('sag', aktarimX, ad), ...yazi('eksen', aktarimX, 'ornek', 254) } },
    {
      id: 'buyutec',
      duration: 900,
      patch: { aktarim: null, 'yazi-eksen': null, ...buyutec(GRI, BAK.satir, BAK.sutun), ...yazi('sag', izgaraX, 'once') },
    },
    {
      id: 'donustur',
      duration: 1000,
      patch: {
        ...resim('sol', YER.sol, griAdres(h.sonuc)),
        ...yazi('sol', ORTA.sol, ad),
        ...buyutec(h.sonuc, BAK.satir, BAK.sutun),
        ...yazi('sag', izgaraX, 'sonra'),
        ...yazi('alt', izgaraX, 'ornek', 290),
      },
    },
    {
      id: 'sonuc',
      duration: 1000,
      patch: {
        'izgara-buyutec': null,
        buyutec: null,
        ...resim('sol', YER.sol, griAdres(GRI)),
        ...yazi('sol', ORTA.sol, 'ozgun'),
        ...resim('sag', YER.sag, griAdres(h.sonuc)),
        ...yazi('sag', ORTA.sag, ad),
        ...yazi('altSol', ORTA.sol, 'aralikOnce', 300),
        ...yazi('alt', ORTA.sag, 'aralikSonra', 300),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'nokta-islemleri',
  sira: 5,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/dijital-goruntu'],
  ilgili: ['goruntu-isleme/histogram', 'goruntu-isleme/esikleme'],
  girdiler: [
    { id: 'islem', min: 0, max: 2, adim: 1, varsayilan: VARSAYILAN.islem },
    { id: 'gama', min: 0.2, max: 3, adim: 0.1, varsayilan: VARSAYILAN.gama },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.x, h.tx, h.a, h.b, h.tablo[0], h.tablo[64], h.tablo[128], h.tablo[192], h.tablo[255], toplam(h.sonuc.v), ...bolge(h.sonuc, BAK.satir, BAK.sutun, 7)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'g = np.array(GRI, np.uint8)',
        'g = g.reshape(64, 64)',
        'x = np.arange(256)',
        'neg = 255 - x',
        'gam = 255 * (x / 255) ** {gama}',
        'a, b = int(g.min()), int(g.max())',
        'ger = (x - a) * 255 / (b - a)',
        'T = [neg, gam, ger][{islem:t}]',
        'T = np.clip(np.round(T), 0, 255)',
        'T = T.astype(np.uint8)',
        '',
        'cikti = T[g]',
        'print(g[20, 22], cikti[20, 22])',
        'print(cikti.min(), cikti.max())',
      ],
      isaret: {
        goruntu: [3, 4],
        kosegen: [5],
        egri: [6, 7, 8, 9, 10, 11, 12],
        buyutec: [15],
        donustur: [14, 15],
        sonuc: [14, 16],
        ozet: [10, 14],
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
        'x = np.arange(256)',
        'gam = 255 * (x / 255) ** {gama}',
        'a, b = int(g.min()), int(g.max())',
        'ger = (x - a) * 255 / (b - a)',
        'T = [255 - x, gam, ger][{islem:t}]',
        'T = np.clip(np.round(T), 0, 255)',
        'lut = T.astype(np.uint8)',
        'cikti = cv2.LUT(g, lut)',
        '',
        'neg = cv2.bitwise_not(g)',
        'print(cikti.min(), cikti.max())',
      ],
      isaret: {
        goruntu: [4, 5],
        kosegen: [6],
        egri: [7, 8, 9, 10, 11, 12],
        buyutec: [13],
        donustur: [13],
        sonuc: [13, 16],
        ozet: [13, 15],
      },
    },
  },
});
