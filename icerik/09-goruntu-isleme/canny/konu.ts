import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { bayt, canny, gaussFiltre, GRI, N, type Resim } from '@/lib/goruntu.ts';
import { BUYUTEC, buyutec, griAdres, isiAdres, maskeAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Canny'nin dört aşaması: Gauss yumuşatma, gradyan, en büyük olmayanları bastırma ve iki eşikli histerezis.
// Yumuşatma float64 görüntüde yapılıp 8 bite yuvarlanır; Canny bu 8 bitlik görüntüde cv2.Canny ile birebir aynıdır.
// OpenCV'nin varsayılanı L1 büyüklüktür: |gx| + |gy|. Eşikler bu büyüklüğe göredir.
const VARSAYILAN = { alt: 40, ust: 100, sigma: 1 } as const;
const izgaraX = BUYUTEC.x + (7 * BUYUTEC.h) / 2;
// Aday haritasının tonları: güçlü mürekkep, zayıf gri, aday olmayan kağıt.
const TON = [255, 150, 0] as const;

const ikili = (v: readonly number[]): Resim => ({ n: N, m: N, v: v.map((k) => (k ? 0 : 255)) });

// Histerezisi gösterecek 7 × 7 pencere: içinde güçlü kenar, kalan zayıf ve atılan zayıf piksel birlikte olan yer.
// Öyle bir yer yoksa en çok zayıf adayı, o da yoksa en çok güçlü adayı içeren pencere seçilir.
function pencereSec(aday: readonly number[], kenar: readonly number[]) {
  let [enIyi, satir, sutun] = [-1, 3, 3];
  for (let a = 3; a < N - 3; a++) for (let b = 3; b < N - 3; b++) {
    let [g, k, d] = [0, 0, 0];
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const p = (a + i) * N + b + j;
      if (aday[p] === 2) g++;
      else if (aday[p] === 1) {
        if (kenar[p]) k++;
        else d++;
      }
    }
    const puan = (g && k && d ? 1e6 : 0) + (d ? 1e4 : 0) + (k + d) * 100 + g;
    if (puan > enIyi) [enIyi, satir, sutun] = [puan, a, b];
  }
  // Vurgulanan hücre: merkeze en yakın atılan zayıf piksel.
  let [vurgu, uzaklik] = [-1, Infinity];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const p = (satir + i) * N + sutun + j;
    if (aday[p] === 1 && !kenar[p] && i * i + j * j < uzaklik) [vurgu, uzaklik] = [(i + 3) * 7 + j + 3, i * i + j * j];
  }
  return { satir, sutun, vurgu };
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const sigma = Math.max(0.1, g['sigma'] ?? VARSAYILAN.sigma);
  const [a0, u0] = [Math.round(g['alt'] ?? VARSAYILAN.alt), Math.round(g['ust'] ?? VARSAYILAN.ust)];
  const yumusak: Resim = { ...GRI, v: gaussFiltre(GRI, 5, sigma).v.map(bayt) };
  const c = canny(yumusak, a0, u0);
  const kenar = c.kenar.v.map((x) => (x ? 1 : 0));
  const guclu = c.aday.filter((d) => d === 2).length;
  const zayif = c.aday.filter((d) => d === 1).length;
  const kenarSayisi = kenar.reduce<number>((s, x) => s + x, 0);
  return {
    sigma,
    alt: Math.min(a0, u0),
    ust: Math.max(a0, u0),
    ters: a0 > u0,
    yumusak,
    ...c,
    kenarIkili: kenar,
    guclu,
    zayif,
    kalan: kenarSayisi - guclu,
    kenarSayisi,
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const p = pencereSec(h.aday, h.kenarIkili);
  const deger = {
    sigma: h.sigma,
    alt: h.alt,
    ust: h.ust,
    guclu: h.guclu,
    zayif: h.zayif,
    kalan: h.kalan,
    atilan: h.zayif - h.kalan,
    kenarSayisi: h.kenarSayisi,
    satir: p.satir,
    sutun: p.sutun,
  };
  const hesap = { enBuyuk: Math.max(...h.mag) };
  const adayHaritasi: Resim = { n: N, m: N, v: h.aday.map((d) => TON[d as 0 | 1 | 2]) };
  // Histerezisten sonra: kenar olan aday mürekkep, atılan zayıf aday kağıt.
  const sonrasi: Resim = { n: N, m: N, v: h.kenarIkili.map((k) => (k ? 0 : 255)) };
  const sayilar = (kalsin: (i: number) => boolean) => {
    const out: string[] = [];
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const q = (p.satir + i) * N + p.sutun + j;
      out.push(kalsin(q) ? String(h.mag[q]) : '');
    }
    return out;
  };
  const sol = (src: string, etiket: string) => ({ ...resim('sol', YER.sol, src), ...yazi('sol', ORTA.sol, etiket) });
  const sag = (src: string, etiket: string) => ({ ...resim('sag', YER.sag, src), ...yazi('sag', ORTA.sag, etiket) });
  const steps: Step[] = [
    { id: 'goruntu', duration: 800, patch: { ...sol(griAdres(GRI), 'gri'), ...sag(griAdres(ikili(h.kenarIkili)), 'canny') } },
    { id: 'yumusatma', duration: 1000, patch: sag(griAdres(h.yumusak), 'yumusak') },
    { id: 'gradyan', duration: 1000, patch: { ...sol(griAdres(h.yumusak), 'yumusak'), ...sag(isiAdres({ n: N, m: N, v: h.mag }), 'gradyan') } },
    {
      id: 'bastirma',
      duration: 1000,
      patch: { ...sol(isiAdres({ n: N, m: N, v: h.mag }), 'gradyan'), ...sag(griAdres(ikili(h.aday)), 'ince') },
    },
    { id: 'iki-esik', duration: 1000, patch: { ...sag(griAdres(adayHaritasi), 'adaylar'), ...yazi('sayi', ORTA.sag, 'esikSayi', 304) } },
    {
      id: 'histerezis',
      duration: 1100,
      patch: {
        'resim-sag': null,
        'yazi-sag': null,
        'yazi-sayi': null,
        ...sol(griAdres(adayHaritasi), 'adaylar'),
        ...buyutec(adayHaritasi, p.satir, p.sutun, { sayi: sayilar((q) => h.aday[q]! > 0), vurgu: p.vurgu }),
        ...yazi('buyutec', izgaraX, 'oncesi', 280),
      },
    },
    {
      id: 'baglanti',
      duration: 1100,
      patch: {
        ...sol(griAdres(sonrasi), 'sonrasi'),
        ...buyutec(sonrasi, p.satir, p.sutun, { sayi: sayilar((q) => h.kenarIkili[q] === 1), vurgu: p.vurgu }),
        ...yazi('buyutec', izgaraX, 'kalanAtilan', 280),
      },
    },
    {
      id: 'sonuc',
      duration: 1000,
      patch: {
        'izgara-buyutec': null,
        buyutec: null,
        'yazi-buyutec': null,
        ...sol(maskeAdres(GRI, h.kenarIkili), 'ustunde'),
        ...sag(griAdres(ikili(h.kenarIkili)), 'canny'),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  // Uyarı önceliği: ters eşikler, hiç kenar yok, atılan zayıf piksel yok.
  const uyari = h.ters ? 'ters' : h.guclu === 0 ? 'kenarYok' : h.zayif === h.kalan ? 'atilanYok' : null;
  return { timeline: { initial: { deger, hesap }, steps }, ...(uyari ? { uyari } : {}) };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'canny',
  sira: 10,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/kenar-bulma', 'goruntu-isleme/yumusatma'],
  ilgili: ['goruntu-isleme/esikleme', 'goruntu-isleme/segmentasyon', 'arama/dfs'],
  girdiler: [
    { id: 'alt', min: 10, max: 200, adim: 10, varsayilan: VARSAYILAN.alt },
    { id: 'ust', min: 20, max: 300, adim: 10, varsayilan: VARSAYILAN.ust },
    { id: 'sigma', min: 0.5, max: 1.5, adim: 0.5, varsayilan: VARSAYILAN.sigma },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.kenarSayisi, h.guclu, h.zayif, h.kalan, h.mag.reduce((a, b) => a + b, 0), h.yumusak.v.reduce((a, b) => a + b, 0)];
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
        'lo, hi = sorted(({alt:t}, {ust:t}))',
        '',
        'x = np.arange(5) - 2',
        'k = np.exp(-x**2 / (2 * {sigma}**2))',
        'k /= k.sum()',
        'p = np.pad(g, 2, mode="reflect")',
        'y = sum(k[j] * p[:, j:j + 64]',
        '        for j in range(5))',
        'y = sum(k[j] * y[j:j + 64]',
        '        for j in range(5))',
        'u = np.round(y).clip(0, 255)',
        '',
        'q = np.pad(u, 1, mode="edge")',
        'q = q.astype(np.int64)',
        'def kay(q, a, b):',
        '    return q[1 + a:65 + a,',
        '             1 + b:65 + b]',
        'dx = (kay(q, -1, 1) + kay(q, 1, 1)',
        '      + 2 * kay(q, 0, 1)',
        '      - kay(q, -1, -1) - kay(q, 1, -1)',
        '      - 2 * kay(q, 0, -1))',
        'dy = (kay(q, 1, -1) + kay(q, 1, 1)',
        '      + 2 * kay(q, 1, 0)',
        '      - kay(q, -1, -1) - kay(q, -1, 1)',
        '      - 2 * kay(q, -1, 0))',
        'mag = np.abs(dx) + np.abs(dy)',
        '',
        'ax, ay = np.abs(dx), np.abs(dy) << 15',
        't22 = ax * 13573',
        'yatay = ay < t22',
        'dikey = ay > t22 + (ax << 16)',
        'capraz = ~yatay & ~dikey',
        'ayni = (dx < 0) == (dy < 0)',
        'M = np.pad(mag, 1)',
        'tepe = (yatay',
        '    & (mag > kay(M, 0, -1))',
        '    & (mag >= kay(M, 0, 1)))',
        'tepe |= (dikey',
        '    & (mag > kay(M, -1, 0))',
        '    & (mag >= kay(M, 1, 0)))',
        'tepe |= (capraz & ayni',
        '    & (mag > kay(M, -1, -1))',
        '    & (mag > kay(M, 1, 1)))',
        'tepe |= (capraz & ~ayni',
        '    & (mag > kay(M, -1, 1))',
        '    & (mag > kay(M, 1, -1)))',
        '',
        'aday = tepe & (mag > lo)',
        'kenar = aday & (mag > hi)',
        'while True:',
        '    K = np.pad(kenar, 1)',
        '    kom = np.zeros_like(kenar)',
        '    for i in (-1, 0, 1):',
        '        for j in (-1, 0, 1):',
        '            kom |= kay(K, i, j)',
        '    yeni = aday & kom',
        '    if (yeni == kenar).all():',
        '        break',
        '    kenar = yeni',
        'print(kenar.sum())',
      ],
      isaret: {
        goruntu: [3, 4, 64],
        yumusatma: [7, 8, 9, 10, 11, 12, 13, 14, 15],
        gradyan: [17, 18, 22, 23, 24, 25, 26, 27, 28, 29, 30],
        bastirma: [32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50],
        'iki-esik': [5, 52, 53],
        histerezis: [54, 55, 56, 57, 58, 59, 60],
        baglanti: [60, 61, 62, 63],
        sonuc: [64],
        ozet: [11, 30, 39, 52, 60],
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
        'b = cv2.GaussianBlur(',
        '    g64, (5, 5), {sigma})',
        'u = np.round(b).clip(0, 255)',
        'u = u.astype(np.uint8)',
        '',
        'kenar = cv2.Canny(',
        '    u, {alt:t}, {ust:t})',
        'print((kenar > 0).sum())',
        '',
        'k2 = cv2.Canny(',
        '    u, {alt:t}, {ust:t},',
        '    L2gradient=True)',
      ],
      isaret: {
        goruntu: [4, 5, 13, 14],
        yumusatma: [8, 9, 10, 11],
        gradyan: [13, 14, 17, 18, 19],
        bastirma: [13, 14],
        'iki-esik': [14],
        histerezis: [14],
        baglanti: [13, 14],
        sonuc: [15],
        ozet: [8, 9, 13, 14],
      },
    },
  },
});
