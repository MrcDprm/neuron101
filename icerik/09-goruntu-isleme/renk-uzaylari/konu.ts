import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { GRI, griyeCevir, kanal, N, RENKLI, rgbHsv, tonKaydir, type Resim } from '@/lib/goruntu.ts';
import { BOY, griAdres, ORTA, renkAdres, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Aynı renkli görüntü iki uzayda: RGB'nin kırmızı, yeşil ve mavi kanalı ya da HSV'nin ton, doygunluk ve değeri.
// OpenCV'nin 8 bitlik HSV'sinde ton 0 ile 180 arasındadır, bir bayta sığsın diye: derecenin yarısı. Ton kaydırılınca
// renk değişir, değer kanalı aynı kalır; gri dönüşümün ortalaması da az değişir.
const VARSAYILAN = { uzay: 1, kayma: 90 } as const;
// Seçili piksel: çilekli topun ortası.
const PIKSEL = { satir: 12, sutun: 30 } as const;
const KANAL = 72;
const KANAL_Y = 92;
const kanalX = (k: number) => YER.sag.x + k * (KANAL + 4);
const OLCEK = BOY / N;

// Bütün görüntünün HSV'si girdiden bağımsızdır; bir kez hesaplanır.
const HSV: readonly number[] = Array.from({ length: N * N }, (_, i) => rgbHsv(RENKLI[3 * i]!, RENKLI[3 * i + 1]!, RENKLI[3 * i + 2]!)).flat();
const griyeAl = (rgb: readonly number[]): Resim => ({ n: N, m: N, v: Array.from({ length: N * N }, (_, i) => griyeCevir(rgb[3 * i]!, rgb[3 * i + 1]!, rgb[3 * i + 2]!)) });
const ortalama = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export function hesapla(g: Readonly<Record<string, number>>) {
  const uzay = Math.min(1, Math.max(0, Math.round(g['uzay'] ?? VARSAYILAN.uzay)));
  const kayma = Math.min(179, Math.max(0, Math.round(g['kayma'] ?? VARSAYILAN.kayma)));
  const i = PIKSEL.satir * N + PIKSEL.sutun;
  const [r, gr, b] = [RENKLI[3 * i]!, RENKLI[3 * i + 1]!, RENKLI[3 * i + 2]!];
  const [h, s, v] = [HSV[3 * i]!, HSV[3 * i + 1]!, HSV[3 * i + 2]!];
  const kayik = tonKaydir(RENKLI, kayma);
  const gri2 = griyeAl(kayik);
  let vFark = 0;
  for (let j = 0; j < N * N; j++) {
    const v2 = Math.max(kayik[3 * j]!, kayik[3 * j + 1]!, kayik[3 * j + 2]!);
    vFark = Math.max(vFark, Math.abs(v2 - HSV[3 * j + 2]!));
  }
  return {
    uzay,
    kayma,
    r,
    g: gr,
    b,
    h,
    s,
    v,
    gri: GRI.v[i]!,
    h2: (h + kayma) % 180,
    kayik,
    gri2,
    ort1: ortalama(GRI.v),
    ort2: ortalama(gri2.v),
    fark: ortalama(gri2.v.map((x, j) => Math.abs(x - GRI.v[j]!))),
    vFark,
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const deger = { uzay: h.uzay, kayma: h.kayma, r: h.r, g: h.g, b: h.b, h: h.h, s: h.s, v: h.v, derece: 2 * h.h, gri: h.gri, h2: h.h2 };
  const hesap = { ort1: h.ort1, ort2: h.ort2, fark: h.fark, vFark: h.vFark };
  const kaynak = h.uzay === 0 ? RENKLI : HSV;
  const adlar = h.uzay === 0 ? ['kanalR', 'kanalG', 'kanalB'] : ['kanalH', 'kanalS', 'kanalV'];
  const kanallar = ([0, 1, 2] as const).map((k) => ({
    ...resim(`kanal${k}`, { x: kanalX(k), y: KANAL_Y }, griAdres(kanal(kaynak, k)), { w: KANAL, h: KANAL }),
    ...yazi(`kanal${k}`, kanalX(k) + KANAL / 2, adlar[k]!, KANAL_Y + KANAL + 20),
  }));
  const kanalYok = Object.fromEntries([0, 1, 2].flatMap((k) => [[`resim-kanal${k}`, null], [`yazi-kanal${k}`, null]]));
  const kutu = { 'kutu-piksel': { x: YER.sol.x + (PIKSEL.sutun - 1) * OLCEK, y: YER.sol.y + (PIKSEL.satir - 1) * OLCEK, w: 3 * OLCEK, h: 3 * OLCEK } };
  const steps: Step[] = [
    { id: 'renkli', duration: 800, patch: { ...resim('sol', YER.sol, renkAdres(RENKLI)), ...yazi('sol', ORTA.sol, 'renkli'), ...kutu } },
    { id: 'kanallar', duration: 1000, patch: Object.assign({}, ...kanallar, yazi('uzay', ORTA.sag, h.uzay === 0 ? 'rgbKanal' : 'hsvKanal', KANAL_Y + KANAL + 56)) },
    {
      id: 'ton',
      duration: 1000,
      patch: {
        ...kanalYok,
        'yazi-uzay': null,
        ...resim('sag', YER.sag, griAdres(kanal(HSV, 0))),
        ...yazi('sag', ORTA.sag, 'tonKanali'),
        ...yazi('alt', ORTA.sag, 'derece', 300),
      },
    },
    {
      id: 'gri',
      duration: 1000,
      patch: {
        ...resim('sag', YER.sag, griAdres(GRI)),
        ...yazi('sag', ORTA.sag, 'gri'),
        ...yazi('altSol', ORTA.sol, 'pikselGri', 300),
        ...yazi('alt', ORTA.sag, 'formul', 300),
      },
    },
    {
      id: 'kaydir',
      duration: 1000,
      patch: {
        'yazi-altSol': null,
        ...resim('sag', YER.sag, renkAdres(h.kayik)),
        ...yazi('sag', ORTA.sag, 'kayik'),
        ...yazi('alt', ORTA.sag, 'tonDegisti', 300),
      },
    },
    {
      id: 'parlaklik',
      duration: 1000,
      patch: {
        ...resim('sol', YER.sol, griAdres(GRI)),
        ...yazi('sol', ORTA.sol, 'griOnce'),
        ...resim('sag', YER.sag, griAdres(h.gri2)),
        ...yazi('sag', ORTA.sag, 'griSonra'),
        ...yazi('altSol', ORTA.sol, 'ortalama1', 300),
        ...yazi('alt', ORTA.sag, 'ortalama2', 300),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'renk-uzaylari',
  sira: 3,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/dijital-goruntu'],
  ilgili: ['goruntu-isleme/nokta-islemleri', 'goruntu-isleme/esikleme'],
  girdiler: [
    { id: 'uzay', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.uzay },
    { id: 'kayma', min: 0, max: 170, adim: 10, varsayilan: VARSAYILAN.kayma },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.r, h.g, h.b, h.h, h.s, h.v, h.gri, h.h2, h.kayik.reduce((a, b) => a + b, 0), h.gri2.v.reduce((a, b) => a + b, 0), h.vFark];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'rgb = np.array(RENKLI, float)',
        'rgb = rgb.reshape(64, 64, 3)',
        'R, G, B = np.moveaxis(rgb, 2, 0)',
        'y = np.array([.299, .587, .114])',
        'gri = rgb @ y',
        '',
        'V = rgb.max(axis=2)',
        'd = V - rgb.min(axis=2)',
        'S = np.where(V > 0, d / V, 0)',
        'e = np.maximum(d, 1e-9)',
        'H = np.select([V == R, V == G],',
        '    [(G - B) / e, (B - R) / e + 2],',
        '    (R - G) / e + 4)',
        'H = np.round(H * 30) % 180',
        'S = np.round(S * 255) / 255',
        'print(H[12, 30], S[12, 30] * 255)',
        '',
        'H2 = (H + {kayma:t}) % 180',
        'n = np.array([5, 3, 1])[:, None, None]',
        'k = (n + H2 / 30) % 6',
        'w = np.minimum(k, 4 - k).clip(0, 1)',
        'rgb2 = np.floor(V - V * S * w)',
        'rgb2 = np.moveaxis(rgb2, 0, 2)',
        'print(gri.mean(), (rgb2 @ y).mean())',
      ],
      isaret: {
        renkli: [3, 4],
        kanallar: [5, 9, 10, 11],
        ton: [13, 14, 15, 16, 17, 18],
        gri: [6, 7],
        kaydir: [20, 21, 22, 23, 24, 25],
        parlaklik: [26],
        ozet: [7, 16, 20],
      },
    },
    kutuphane: {
      kutuphane: 'OpenCV',
      satirlar: [
        'import cv2',
        'import numpy as np',
        '',
        'rgb = np.array(RENKLI, np.uint8)',
        'rgb = rgb.reshape(64, 64, 3)',
        'R, G, B = cv2.split(rgb)',
        'gri = cv2.cvtColor(',
        '    rgb, cv2.COLOR_RGB2GRAY)',
        'hsv = cv2.cvtColor(',
        '    rgb, cv2.COLOR_RGB2HSV)',
        'H, S, V = cv2.split(hsv)',
        'print(H.max())',
        '',
        'H2 = (H.astype(int) + {kayma:t}) % 180',
        'hsv2 = cv2.merge(',
        '    [H2.astype(np.uint8), S, V])',
        'rgb2 = cv2.cvtColor(',
        '    hsv2, cv2.COLOR_HSV2RGB)',
        'gri2 = cv2.cvtColor(',
        '    rgb2, cv2.COLOR_RGB2GRAY)',
        'print(gri.mean(), gri2.mean())',
      ],
      isaret: {
        renkli: [4, 5],
        kanallar: [6, 9, 10, 11],
        ton: [11, 12],
        gri: [7, 8],
        kaydir: [14, 15, 16, 17, 18],
        parlaklik: [19, 20, 21],
        ozet: [9, 10, 14],
      },
    },
  },
});
