import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { blokla, bolge, GRI, N, nicele, seyrelt } from '@/lib/goruntu.ts';
import { BOY, buyutec, BUYUTEC, griAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Örnekleme: her adım pikselden birini tutmak; küçük görüntü 224 pikselde çizilince bloklu görünür. Niceleme:
// 256 düzeyi 2^bit düzeye indirmek; yumuşak geçişlerde basamak ve yalancı kontur çıkar. Seyreltme girdisi bir üstür,
// adım 2^us: 1, 2, 4 ya da 8. Yalnızca 64'ü tam bölen adımlar OpenCV'nin INTER_NEAREST küçültmesiyle birebir tutar.
const VARSAYILAN = { us: 2, bit: 3 } as const;
// Büyütecin baktığı yer: fıstıklı topun ortası, ışığın azaldığı yön; değerler 150 ile 180 arasında yumuşakça iner.
const BAK = { satir: 27, sutun: 31 } as const;
// Yalancı konturun en iyi görüldüğü bölge, iki topun gölgeli yüzü; sağdaki görüntünün üstünde kesikli kutu.
const KONTUR = { satir: 4, sutun: 16, boy: 34, en: 30 } as const;
const OLCEK = BOY / N;
const izgaraX = BUYUTEC.x + (7 * BUYUTEC.h) / 2;

const sinirla = (v: number, a: number, b: number) => Math.min(b, Math.max(a, Math.round(v)));
const farkliSayisi = (v: readonly number[]) => new Set(v.filter((x) => x >= 0)).size;
const toplam = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);

export function hesapla(g: Readonly<Record<string, number>>) {
  const us = sinirla(g['us'] ?? VARSAYILAN.us, 0, 3);
  const bit = sinirla(g['bit'] ?? VARSAYILAN.bit, 1, 8);
  const adim = 2 ** us;
  const kucuk = seyrelt(GRI, adim);
  const bloklu = blokla(kucuk, adim);
  const nicel = nicele(GRI, bit);
  const ikisi = nicele(bloklu, bit);
  return {
    us,
    bit,
    adim,
    kucuk,
    bloklu,
    nicel,
    ikisi,
    farkli: farkliSayisi(nicel.v),
    kOzgun: farkliSayisi(bolge(GRI, BAK.satir, BAK.sutun, 7)),
    kNicel: farkliSayisi(bolge(nicel, BAK.satir, BAK.sutun, 7)),
    bayt: (kucuk.n * kucuk.m * bit) / 8,
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const deger = { adim: h.adim, kenar: h.kucuk.n, piksel: h.kucuk.n * h.kucuk.m, bit: h.bit, duzey: 2 ** h.bit, aralik: 2 ** (8 - h.bit) };
  const hesap = { farkli: h.farkli, kOzgun: h.kOzgun, kNicel: h.kNicel, bayt: h.bayt };
  const kontur = {
    'kutu-kontur': { x: YER.sag.x + KONTUR.sutun * OLCEK, y: YER.sag.y + KONTUR.satir * OLCEK, w: KONTUR.en * OLCEK, h: KONTUR.boy * OLCEK },
  };
  const ozgun = { ...resim('sol', YER.sol, griAdres(GRI)), ...yazi('sol', ORTA.sol, 'ozgun') };
  const buyutecYok = { 'izgara-buyutec': null, buyutec: null };
  const steps: Step[] = [
    { id: 'goruntu', duration: 800, patch: ozgun },
    {
      id: 'seyrelt',
      duration: 1000,
      patch: {
        ...resim('sag', YER.sag, griAdres(h.bloklu)),
        ...yazi('sag', ORTA.sag, 'seyrek'),
        ...yazi('altSol', ORTA.sol, 'ozgunPiksel', 300),
        ...yazi('alt', ORTA.sag, 'piksel', 300),
      },
    },
    {
      // Adım 1'de hiçbir piksel atılmaz; 8 bitte niceleme bir şey değiştirmez. Metin bu uçları ayrı anlatır.
      id: h.adim === 1 ? 'blok-tam' : 'blok',
      duration: 1000,
      patch: {
        'resim-sag': null,
        'yazi-altSol': null,
        ...resim('sol', YER.sol, griAdres(h.bloklu)),
        ...yazi('sol', ORTA.sol, 'seyrek'),
        ...buyutec(h.bloklu, BAK.satir, BAK.sutun),
        ...yazi('sag', izgaraX, 'buyutec'),
        ...yazi('alt', izgaraX, 'blok', 290),
      },
    },
    {
      id: 'nicele',
      duration: 1000,
      patch: {
        ...buyutecYok,
        ...ozgun,
        ...resim('sag', YER.sag, griAdres(h.nicel)),
        ...yazi('sag', ORTA.sag, 'nicel'),
        ...yazi('alt', ORTA.sag, 'farkli', 300),
      },
    },
    {
      id: h.bit === 8 ? 'basamak-tam' : 'basamak',
      duration: 1000,
      patch: {
        'resim-sag': null,
        ...resim('sol', YER.sol, griAdres(h.nicel)),
        ...yazi('sol', ORTA.sol, 'nicel'),
        ...buyutec(h.nicel, BAK.satir, BAK.sutun),
        ...yazi('sag', izgaraX, 'buyutec'),
        ...yazi('alt', izgaraX, 'basamak', 290),
      },
    },
    {
      id: h.bit === 8 ? 'kontur-tam' : 'kontur',
      duration: 1000,
      patch: {
        ...buyutecYok,
        ...ozgun,
        ...resim('sag', YER.sag, griAdres(h.nicel)),
        ...yazi('sag', ORTA.sag, 'nicel'),
        ...yazi('alt', ORTA.sag, 'kontur', 300),
        ...kontur,
      },
    },
    {
      id: 'ikisi',
      duration: 1000,
      patch: {
        'kutu-kontur': null,
        ...resim('sag', YER.sag, griAdres(h.ikisi)),
        ...yazi('sag', ORTA.sag, 'ikisi'),
        ...yazi('altSol', ORTA.sol, 'ozgunBayt', 300),
        ...yazi('alt', ORTA.sag, 'bayt', 300),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'ornekleme',
  sira: 2,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/dijital-goruntu'],
  ilgili: ['goruntu-isleme/renk-uzaylari', 'goruntu-isleme/histogram'],
  girdiler: [
    { id: 'us', min: 0, max: 3, adim: 1, varsayilan: VARSAYILAN.us },
    { id: 'bit', min: 1, max: 8, adim: 1, varsayilan: VARSAYILAN.bit },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.kucuk.n, toplam(h.kucuk.v), h.farkli, toplam(h.nicel.v), toplam(h.ikisi.v), h.bayt, ...bolge(h.nicel, BAK.satir, BAK.sutun, 7)];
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
        'a = 2 ** {us:t}',
        'k = g[::a, ::a]',
        'print(k.shape)',
        'b = np.repeat(k, a, axis=0)',
        'b = np.repeat(b, a, axis=1)',
        '',
        'bit = {bit:t}',
        'q, L = 2 ** (8 - bit), 2 ** bit',
        'n = g.astype(int) // q * 255',
        'n = np.round(n / (L - 1))',
        'print(len(np.unique(n)))',
        'print(n[24:31, 28:35])',
        '',
        'print(k.size * bit // 8)',
      ],
      isaret: {
        goruntu: [3, 4],
        seyrelt: [5, 6, 7],
        blok: [8, 9],
        'blok-tam': [8, 9],
        nicele: [11, 12, 13, 14, 15],
        basamak: [13, 14, 16],
        'basamak-tam': [13, 14, 16],
        kontur: [14, 15],
        'kontur-tam': [14, 15],
        ikisi: [18],
        ozet: [6, 14],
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
        'a = 2 ** {us:t}',
        'k = cv2.resize(g, (64 // a, 64 // a),',
        '    interpolation=cv2.INTER_NEAREST)',
        'b = cv2.resize(k, (64, 64),',
        '    interpolation=cv2.INTER_NEAREST)',
        '',
        'bit = {bit:t}',
        'q, L = 2 ** (8 - bit), 2 ** bit',
        'x = np.arange(256) // q * 255',
        'lut = np.round(x / (L - 1))',
        'n = cv2.LUT(g, lut.astype(np.uint8))',
      ],
      isaret: {
        goruntu: [4, 5],
        seyrelt: [6, 7, 8],
        blok: [9, 10],
        'blok-tam': [9, 10],
        nicele: [12, 13, 14, 15, 16],
        basamak: [14, 15, 16],
        'basamak-tam': [14, 15, 16],
        kontur: [16],
        'kontur-tam': [16],
        ikisi: [9, 16],
        ozet: [7, 16],
      },
    },
  },
});
