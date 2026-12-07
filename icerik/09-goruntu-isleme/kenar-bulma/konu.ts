import type { Step } from '@root101/cekirdek';
import { konuTanimla, yamaBirlestir, type Uretim } from '@/lib/konu.ts';
import { bolge, buyukluk, GRI, N, sobelX, sobelY } from '@/lib/goruntu.ts';
import { BUYUTEC, buyutec, griAdres, isiAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Kenar, parlaklığın birden değiştiği yerdir. Sobel iki türev çıkarır: x türevi soldan sağa, y türevi yukarıdan
// aşağı değişimi ölçer. İkisinden büyüklük ve yön çıkar; büyüklüğü eşikten büyük pikseller kenar sayılır.
// Türevler float64 görüntüde, OpenCV'nin cv2.Sobel(..., cv2.CV_64F) hesabıyla birebir aynıdır.
const GX = sobelX(GRI);
const GY = sobelY(GRI);
const MAG = buyukluk(GX, GY);
// İki türevin renkleri aynı ölçekle çizilir ki koyulukları karşılaştırılabilsin.
const TUREV_TAVAN = Math.max(...GX.v.map(Math.abs), ...GY.v.map(Math.abs));

// Büyütecin yeri seçilen türeve göre: x türevi için alt topun sol kenarı, dikey bir kenar; y türevi için iki topun
// arasındaki yatay kenar.
const NOKTA = [
  { satir: 27, sutun: 20 },
  { satir: 22, sutun: 30 },
] as const;
const SOBEL = [
  [-1, 0, 1, -2, 0, 2, -1, 0, 1],
  [-1, -2, -1, 0, 0, 0, 1, 2, 1],
] as const;
const VARSAYILAN = { turev: 0, esik: 100 } as const;

// Çekirdek adımında 3 × 3 komşuluk ve çekirdek yan yana, büyük hücrelerle.
const KUCUK = { h: 36, komsu: { x: 316, y: 70 }, cekirdek: { x: 440, y: 70 } } as const;
const izgaraX = BUYUTEC.x + (7 * BUYUTEC.h) / 2;

export function hesapla(g: Readonly<Record<string, number>>) {
  const turev = Math.round(g['turev'] ?? VARSAYILAN.turev) === 1 ? 1 : 0;
  const esik = Math.max(0, g['esik'] ?? VARSAYILAN.esik);
  const { satir, sutun } = NOKTA[turev];
  const i = satir * N + sutun;
  const [gx, gy, mag] = [GX.v[i]!, GY.v[i]!, MAG.v[i]!];
  // Merkezin iki yanındaki komşular: x türevinde sol ve sağ, y türevinde üst ve alt.
  const [once, sonra] = turev === 0 ? [GRI.v[i - 1]!, GRI.v[i + 1]!] : [GRI.v[i - N]!, GRI.v[i + N]!];
  const kenar = MAG.v.map((m) => (m > esik ? 1 : 0));
  const kenarSayisi = kenar.reduce<number>((a, b) => a + b, 0);
  return {
    turev,
    esik,
    satir,
    sutun,
    merkez: GRI.v[i]!,
    once,
    sonra,
    gx,
    gy,
    mag,
    aci: (Math.atan2(gy, gx) * 180) / Math.PI,
    kenar,
    kenarSayisi,
    komsu: bolge(GRI, satir, sutun, 3),
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const t = h.turev === 0 ? 'x' : 'y';
  const o = h.turev === 0 ? 'y' : 'x';
  const deger = {
    esik: h.esik,
    satir: h.satir,
    sutun: h.sutun,
    merkez: h.merkez,
    once: h.once,
    sonra: h.sonra,
    fark: h.sonra - h.once,
    gx: h.gx,
    gy: h.gy,
    secilen: h.turev === 0 ? h.gx : h.gy,
    mag: h.mag,
    aci: h.aci,
    kenarSayisi: h.kenarSayisi,
    oran: (100 * h.kenarSayisi) / (N * N),
  };
  const hesap = { enBuyuk: Math.max(...MAG.v) };
  const turevResmi = (k: 'x' | 'y') => isiAdres(k === 'x' ? GX : GY, TUREV_TAVAN);
  const sag = (src: string, etiket: string) => ({ ...resim('sag', YER.sag, src), ...yazi('sag', ORTA.sag, etiket) });
  const buyutecYok = { 'izgara-buyutec': null, buyutec: null, 'yazi-buyutec': null, 'yazi-fark': null } as const;
  const steps: Step[] = [
    {
      id: 'goruntu',
      duration: 800,
      patch: {
        ...resim('gri', YER.sol, griAdres(GRI)),
        ...yazi('gri', ORTA.sol, 'gri'),
        ...buyutec(GRI, h.satir, h.sutun),
        ...yazi('buyutec', izgaraX, 'buyutec', 60),
      },
    },
    { id: `fark-${t}`, duration: 900, patch: { ...buyutec(GRI, h.satir, h.sutun, { vurgu: 24 }), ...yazi('fark', izgaraX, 'fark', 280) } },
    {
      id: `cekirdek-${t}`,
      duration: 1000,
      patch: yamaBirlestir(
        { 'yazi-buyutec': null, 'yazi-fark': null },
        buyutec(GRI, h.satir, h.sutun, { k: 3, yer: KUCUK.komsu, h: KUCUK.h, vurgu: 4 }),
        {
          'izgara-cekirdek': {
            ...KUCUK.cekirdek,
            h: KUCUK.h,
            n: 3,
            v: SOBEL[h.turev].map((w) => w / 4).join(','),
            mod: 'isi',
            sayi: SOBEL[h.turev].join(','),
          },
        },
        yazi('komsu', KUCUK.komsu.x + (3 * KUCUK.h) / 2, 'komsu', 200),
        yazi('cekirdek', KUCUK.cekirdek.x + (3 * KUCUK.h) / 2, `cekirdek-${t}`, 200),
        yazi('toplam', 432, `toplam-${t}`, 240),
      ),
    },
    {
      id: `turev-${t}`,
      duration: 1000,
      patch: {
        ...buyutecYok,
        'izgara-cekirdek': null,
        'yazi-komsu': null,
        'yazi-cekirdek': null,
        'yazi-toplam': null,
        ...sag(turevResmi(t), `turev-${t}`),
      },
    },
    { id: `turev-${o}`, duration: 1000, patch: sag(turevResmi(o), `turev-${o}`) },
    { id: 'buyukluk', duration: 1000, patch: { ...sag(isiAdres(MAG), 'buyukluk'), ...yazi('formul', ORTA.sag, 'formul', 304) } },
    {
      id: 'yon',
      duration: 1000,
      patch: {
        'yazi-formul': null,
        'kutu-nokta': { x: YER.sag.x + (h.sutun - 3) * 3.5, y: YER.sag.y + (h.satir - 3) * 3.5, w: 24.5, h: 24.5 },
        ...yazi('yon', ORTA.sag, 'yon', 304),
      },
    },
    {
      id: 'esik',
      duration: 1000,
      patch: {
        'kutu-nokta': null,
        'yazi-yon': null,
        ...sag(griAdres({ n: N, m: N, v: h.kenar.map((k) => (k ? 0 : 255)) }), 'esik'),
        ...yazi('sayi', ORTA.sag, 'sayi', 304),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'kenar-bulma',
  sira: 9,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/evrisim', 'matematik/gradyan'],
  ilgili: ['goruntu-isleme/canny', 'goruntu-isleme/yumusatma', 'bilgisayarli-goru/hog'],
  girdiler: [
    { id: 'turev', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.turev },
    { id: 'esik', min: 0, max: 400, adim: 10, varsayilan: VARSAYILAN.esik },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.gx, h.gy, h.mag, h.aci, h.kenarSayisi, ...h.komsu, MAG.v.reduce((a, b) => a + b, 0)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'g = np.array(GRI, float)',
        'g = g.reshape(64, 64)',
        'p = np.pad(g, 1, mode="reflect")',
        '',
        'def sobel(p, k):',
        '    o = np.zeros((64, 64))',
        '    for i in range(3):',
        '        for j in range(3):',
        '            o += k[i, j] * p[i:i + 64,',
        '                             j:j + 64]',
        '    return o',
        '',
        'kx = np.array([[-1, 0, 1],',
        '               [-2, 0, 2],',
        '               [-1, 0, 1]])',
        'gx = sobel(p, kx)',
        'gy = sobel(p, kx.T)',
        '',
        'mag = np.hypot(gx, gy)',
        'aci = np.degrees(np.arctan2(gy, gx))',
        'kenar = mag > {esik}',
        'print(kenar.sum())',
      ],
      isaret: {
        goruntu: [3, 4],
        'fark-x': [11, 12],
        'fark-y': [11, 12],
        'cekirdek-x': [7, 8, 9, 10, 11, 12, 13, 15, 16, 17],
        'cekirdek-y': [7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 19],
        'turev-x': [18],
        'turev-y': [19],
        buyukluk: [21],
        yon: [22],
        esik: [23, 24],
        ozet: [18, 19, 21, 23],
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
        'g64 = g.astype(np.float64)',
        '',
        'gx = cv2.Sobel(g64, cv2.CV_64F,',
        '               1, 0, ksize=3)',
        'gy = cv2.Sobel(g64, cv2.CV_64F,',
        '               0, 1, ksize=3)',
        'mag = cv2.magnitude(gx, gy)',
        'aci = np.degrees(np.arctan2(gy, gx))',
        '',
        '_, kenar = cv2.threshold(',
        '    mag, {esik}, 255,',
        '    cv2.THRESH_BINARY)',
        'print((kenar > 0).sum())',
      ],
      isaret: {
        goruntu: [4, 5],
        'fark-x': [6],
        'fark-y': [6],
        'cekirdek-x': [8, 9],
        'cekirdek-y': [10, 11],
        'turev-x': [8, 9],
        'turev-y': [10, 11],
        buyukluk: [12],
        yon: [13],
        esik: [15, 16, 17, 18],
        ozet: [8, 10, 12, 15],
      },
    },
  },
});
