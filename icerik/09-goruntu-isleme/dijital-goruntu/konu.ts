import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { bolge, GRI, kanal, N, RENKLI } from '@/lib/goruntu.ts';
import { buyutec, griAdres, ORTA, renkAdres, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Görüntü bir sayı tablosudur: büyüteç bir pikselin çevresindeki 7 × 7 sayıyı gösterir. Satır yukarıdan aşağı,
// sütun soldan sağa artar; gri görüntüde her sayı bir bayttır. Renkli görüntüde her piksel üç sayıdır.
const VARSAYILAN = { satir: 27, sutun: 20 } as const;
const KANAL = 72;
const KANAL_Y = 92;
const kanalX = (k: number) => YER.sag.x + k * (KANAL + 4);

export function hesapla(g: Readonly<Record<string, number>>) {
  const satir = Math.min(N - 1, Math.max(0, Math.round(g['satir'] ?? VARSAYILAN.satir)));
  const sutun = Math.min(N - 1, Math.max(0, Math.round(g['sutun'] ?? VARSAYILAN.sutun)));
  const sira = satir * N + sutun;
  const [r, gr, b] = [RENKLI[3 * sira]!, RENKLI[3 * sira + 1]!, RENKLI[3 * sira + 2]!];
  return { satir, sutun, sira, deger: GRI.v[sira]!, r, g: gr, b, komsu: bolge(GRI, satir, sutun, 7) };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const deger = { satir: h.satir, sutun: h.sutun, deger: h.deger, sira: h.sira, r: h.r, g: h.g, b: h.b };
  const hesap = { ikilik: h.deger.toString(2).padStart(8, '0'), enKucuk: Math.min(...GRI.v), enBuyuk: Math.max(...GRI.v) };
  const izgaraX = 336 + (7 * 26) / 2;
  const kanallar = ([0, 1, 2] as const).flatMap((k) => [
    resim(`kanal${k}`, { x: kanalX(k), y: KANAL_Y }, griAdres(kanal(RENKLI, k)), { w: KANAL, h: KANAL }),
    yazi(`kanal${k}`, kanalX(k) + KANAL / 2, ['kirmizi', 'yesil', 'mavi'][k]!, KANAL_Y + KANAL + 20),
  ]);
  const steps: Step[] = [
    { id: 'goruntu', duration: 800, patch: { ...resim('gri', YER.sol, griAdres(GRI)), ...yazi('gri', ORTA.sol, 'gri') } },
    { id: 'buyutec', duration: 900, patch: { ...buyutec(GRI, h.satir, h.sutun), ...yazi('buyutec', izgaraX, 'buyutec', 60) } },
    { id: 'konum', duration: 900, patch: { ...buyutec(GRI, h.satir, h.sutun, { vurgu: 24 }), ...yazi('konum', izgaraX, 'konum', 280) } },
    { id: 'bit', duration: 900, patch: yazi('bit', izgaraX, 'bit', 302) },
    {
      id: 'kanallar',
      duration: 1000,
      patch: {
        'izgara-buyutec': null,
        buyutec: null,
        'yazi-buyutec': null,
        'yazi-konum': null,
        'yazi-bit': null,
        ...resim('gri', YER.sol, renkAdres(RENKLI)),
        ...yazi('gri', ORTA.sol, 'renkli'),
        ...Object.assign({}, ...kanallar),
        ...yazi('piksel', ORTA.sag, 'piksel', KANAL_Y + KANAL + 56),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'dijital-goruntu',
  sira: 1,
  sahne: { tur: 'piksel' },
  onKosul: ['matematik/vektor'],
  ilgili: ['goruntu-isleme/ornekleme', 'goruntu-isleme/renk-uzaylari'],
  girdiler: [
    { id: 'satir', min: 0, max: N - 1, adim: 1, varsayilan: VARSAYILAN.satir },
    { id: 'sutun', min: 0, max: N - 1, adim: 1, varsayilan: VARSAYILAN.sutun },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.deger, h.r, h.g, h.b, ...h.komsu];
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
        'print(g.shape, g.dtype)',
        '',
        's, c = {satir:t}, {sutun:t}',
        'print(g[s, c])',
        'a, b = max(s - 3, 0), max(c - 3, 0)',
        'print(g[a:s + 4, b:c + 4])',
        'print(format(g[s, c], "08b"))',
        '',
        'rgb = np.array(RENKLI, np.uint8)',
        'rgb = rgb.reshape(64, 64, 3)',
        'print(rgb[s, c])',
      ],
      isaret: { goruntu: [3, 4, 5], buyutec: [9, 10], konum: [7, 8], bit: [5, 11], kanallar: [13, 14, 15], ozet: [4, 14] },
    },
    kutuphane: {
      kutuphane: 'OpenCV',
      satirlar: [
        'import cv2',
        'import numpy as np',
        '',
        'rgb = np.array(RENKLI, np.uint8)',
        'rgb = rgb.reshape(64, 64, 3)',
        'g = cv2.cvtColor(',
        '    rgb, cv2.COLOR_RGB2GRAY)',
        '',
        's, c = {satir:t}, {sutun:t}',
        'print(g[s, c], rgb[s, c])',
        'r, gr, b = cv2.split(rgb)',
      ],
      isaret: { goruntu: [6, 7], buyutec: [10], konum: [9, 10], bit: [10], kanallar: [4, 5, 11], ozet: [6, 7] },
    },
  },
});
