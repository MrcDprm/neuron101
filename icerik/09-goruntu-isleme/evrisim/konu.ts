import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, yamaBirlestir, type Uretim } from '@/lib/konu.ts';
import { bayt, bayta, filtrele, GRI, N, type Resim, yansit } from '@/lib/goruntu.ts';
import { buyutec, griAdres, maskeAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Evrişim: 3 × 3 çekirdek bir pikselin komşuluğuna bakar, dokuz çarpım toplanır ve tek çıktı pikseli doğar.
// Hesap OpenCV'nin filter2D'si gibi float64 görüntüde yapılır, kenarda BORDER_REFLECT_101 ile; çizerken sonuç
// yuvarlanıp 0-255'e kırpılır. Keskinleştirme ve kabartmada eksi ağırlık olduğu için toplam bu aralığı aşabilir.
const VARSAYILAN = { cekirdek: 1, satir: 21, sutun: 43 } as const;

// yazi: çekirdek ızgarasındaki hücre yazıları. Kutuda 1/9, ondalık yazılmasın diye kesir olarak durur.
const CEKIRDEKLER: readonly { ad: string; w: readonly number[]; yazi: readonly string[] }[] = [
  { ad: 'kutu', w: new Array<number>(9).fill(1 / 9), yazi: new Array<string>(9).fill('1/9') },
  { ad: 'keskin', w: [0, -1, 0, -1, 5, -1, 0, -1, 0], yazi: ['0', '-1', '0', '-1', '5', '-1', '0', '-1', '0'] },
  { ad: 'kabartma', w: [-2, -1, 0, -1, 1, 1, 0, 1, 2], yazi: ['-2', '-1', '0', '-1', '1', '1', '0', '1', '2'] },
];

// Sahnede sağ taraf: solda komşuluk, sağda çekirdek, ikisi de 3 × 3 ve 36 piksellik hücreli; aralarında çarpı işareti.
const HUCRE = 36;
const KOMSU = { x: 312, y: 64 } as const;
const CEK = { x: 446, y: 64 } as const;
const ORTA_KOMSU = KOMSU.x + (3 * HUCRE) / 2;
const ORTA_CEK = CEK.x + (3 * HUCRE) / 2;
const ARA_X = (KOMSU.x + 3 * HUCRE + CEK.x) / 2;

const komsuluk = (r: Resim, satir: number, sutun: number) =>
  [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => r.v[yansit(satir + i, r.m) * r.n + yansit(sutun + j, r.n)]!));

// Kutu çekirdeğinde 1/9 gibi kesirler dile göre ondalık yazılmasın diye çarpım değer/9 biçiminde yazılır.
const carpimYazisi = (c: number, d: number, w: number) => (c === 0 ? `${d}/9` : String(w * d));

export function hesapla(g: Readonly<Record<string, number>>) {
  const c = Math.min(2, Math.max(0, Math.round(g['cekirdek'] ?? VARSAYILAN.cekirdek)));
  const satir = Math.min(N - 1, Math.max(0, Math.round(g['satir'] ?? VARSAYILAN.satir)));
  const sutun = Math.min(N - 1, Math.max(0, Math.round(g['sutun'] ?? VARSAYILAN.sutun)));
  const w = CEKIRDEKLER[c]!.w;
  const o = filtrele(GRI, w, 3);
  const sutun2 = sutun < N - 1 ? sutun + 1 : sutun - 1;
  const toplam = o.v[satir * N + sutun]!;
  const toplam2 = o.v[satir * N + sutun2]!;
  const kenarToplam = o.v[sutun]!;
  return {
    c,
    satir,
    sutun,
    sutun2,
    w,
    o,
    toplam,
    cikti: bayt(toplam),
    toplam2,
    cikti2: bayt(toplam2),
    kenarToplam,
    kenarCikti: bayt(kenarToplam),
    altta: o.v.filter((x) => x < 0).length,
    ustte: o.v.filter((x) => x > 255).length,
    enKucuk: Math.min(...o.v),
    enBuyuk: Math.max(...o.v),
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const ad = CEKIRDEKLER[h.c]!.ad;
  const deger = {
    satir: h.satir,
    sutun: h.sutun,
    sutun2: h.sutun2,
    toplam: h.toplam,
    cikti: h.cikti,
    toplam2: h.toplam2,
    cikti2: h.cikti2,
    kenarToplam: h.kenarToplam,
    kenarCikti: h.kenarCikti,
    altta: h.altta,
    ustte: h.ustte,
    enKucuk: h.enKucuk,
    enBuyuk: h.enBuyuk,
  };
  const enBuyukW = Math.max(...h.w.map(Math.abs));
  // Büyüteç 3 × 3 komşuluğu gösterir; görüntünün dışına taşan hücreler yansıyan değerle dolar.
  const izgara = (satir: number, sutun: number, carpim: boolean): StatePatch => {
    const d = komsuluk(GRI, satir, sutun);
    const p = d.map((x, i) => h.w[i]! * x);
    const enBuyukP = Math.max(1e-9, ...p.map(Math.abs));
    return yamaBirlestir(buyutec(GRI, satir, sutun, { k: 3, yer: KOMSU, h: HUCRE }), {
      'izgara-buyutec': carpim
        ? { mod: 'isi', v: p.map((x) => Number((x / enBuyukP).toFixed(3))).join(','), sayi: d.map((x, i) => carpimYazisi(h.c, x, h.w[i]!)).join(',') }
        : { mod: 'gri', v: d.map((x) => Number((1 - x / 255).toFixed(3))).join(','), sayi: d.join(',') },
    });
  };
  const cekirdek: StatePatch = {
    'izgara-cekirdek': {
      x: CEK.x,
      y: CEK.y,
      h: HUCRE,
      n: 3,
      mod: 'isi',
      v: h.w.map((x) => Number((x / enBuyukW).toFixed(3))).join(','),
      sayi: CEKIRDEKLER[h.c]!.yazi.join(','),
    },
  };
  const sonuclar = (t: string, c: string) => ({ ...yazi('toplam', ARA_X, t, 200), ...yazi('cikti', ARA_X, c, 226) });
  const tasma = h.o.v.map((x) => (x < 0 || x > 255 ? 1 : 0));
  const steps: Step[] = [
    { id: 'goruntu', duration: 800, patch: { ...resim('sol', YER.sol, griAdres(GRI)), ...yazi('sol', ORTA.sol, 'gri') } },
    { id: 'komsuluk', duration: 900, patch: { ...izgara(h.satir, h.sutun, false), ...yazi('sag1', ORTA_KOMSU, 'komsuluk') } },
    { id: `cekirdek-${ad}`, duration: 1000, patch: { ...cekirdek, ...yazi('sag2', ORTA_CEK, 'cekirdek'), ...yazi('carp', ARA_X, '×', 128) } },
    { id: 'carpim', duration: 1000, patch: { ...izgara(h.satir, h.sutun, true), ...yazi('sag1', ORTA_KOMSU, 'carpimlar') } },
    { id: 'toplam', duration: 900, patch: sonuclar('toplam', 'cikti') },
    { id: 'kaydir', duration: 1000, patch: { ...izgara(h.satir, h.sutun2, true), ...yazi('sag1', ORTA_KOMSU, 'kaydir'), ...sonuclar('toplam2', 'cikti2') } },
    {
      id: 'kenar',
      duration: 1100,
      patch: {
        ...izgara(0, h.sutun, false),
        ...yazi('sag1', ORTA_KOMSU, 'kenar'),
        ...sonuclar('toplamKenar', 'ciktiKenar'),
        'kutu-dolgu': { x: KOMSU.x, y: KOMSU.y, w: 3 * HUCRE, h: HUCRE },
      },
    },
    {
      id: `cikti-${ad}`,
      duration: 1000,
      patch: {
        'izgara-buyutec': null,
        buyutec: null,
        'izgara-cekirdek': null,
        'kutu-dolgu': null,
        'yazi-sag2': null,
        'yazi-carp': null,
        'yazi-toplam': null,
        'yazi-cikti': null,
        ...resim('sag', YER.sag, griAdres(bayta(h.o))),
        ...yazi('sag1', ORTA.sag, `cikti-${ad}`),
      },
    },
    ...(h.c === 0
      ? []
      : [{ id: 'tasma', duration: 1000, patch: { ...resim('sag', YER.sag, maskeAdres(bayta(h.o), tasma)), ...yazi('sag1', ORTA.sag, 'tasma') } }]),
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap: {} }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'evrisim',
  sira: 7,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/dijital-goruntu', 'matematik/nokta-carpim'],
  ilgili: ['goruntu-isleme/yumusatma', 'goruntu-isleme/kenar-bulma', 'evrisimli-aglar/evrisim-katmani'],
  girdiler: [
    { id: 'cekirdek', min: 0, max: 2, adim: 1, varsayilan: VARSAYILAN.cekirdek },
    { id: 'satir', min: 0, max: N - 1, adim: 1, varsayilan: VARSAYILAN.satir },
    { id: 'sutun', min: 0, max: N - 1, adim: 1, varsayilan: VARSAYILAN.sutun },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.toplam, h.cikti, h.toplam2, h.kenarToplam, h.altta, h.ustte, h.enKucuk, h.enBuyuk];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'g = np.array(GRI, np.float64)',
        'g = g.reshape(64, 64)',
        'K = [np.full((3, 3), 1 / 9),',
        '     np.array([[0, -1, 0],',
        '               [-1, 5, -1],',
        '               [0, -1, 0]]),',
        '     np.array([[-2, -1, 0],',
        '               [-1, 1, 1],',
        '               [0, 1, 2]])]',
        'k = K[{cekirdek:t}]',
        '# reflect: REFLECT_101, c b | a b c',
        'p = np.pad(g, 1, mode="reflect")',
        's, c = {satir:t}, {sutun:t}',
        'w = p[s:s + 3, c:c + 3]',
        'print(w * k, (w * k).sum())',
        'o = np.zeros_like(g)',
        'for i in range(64):',
        '    for j in range(64):',
        '        q = p[i:i + 3, j:j + 3]',
        '        o[i, j] = (q * k).sum()',
        'b = np.clip(np.round(o), 0, 255)',
        'print((o < 0).sum(), (o > 255).sum())',
      ],
      isaret: {
        goruntu: [3, 4],
        komsuluk: [15, 16],
        'cekirdek-kutu': [5, 12],
        'cekirdek-keskin': [6, 7, 8, 12],
        'cekirdek-kabartma': [9, 10, 11, 12],
        carpim: [17],
        toplam: [17, 23],
        kaydir: [19, 20, 21, 22],
        kenar: [13, 14],
        'cikti-kutu': [18, 22, 23],
        'cikti-keskin': [18, 22, 23],
        'cikti-kabartma': [18, 22, 23],
        tasma: [23, 24],
        ozet: [22],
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
        'K = [np.ones((3, 3)) / 9,',
        '     np.array([[0, -1, 0],',
        '               [-1, 5, -1],',
        '               [0, -1, 0]], float),',
        '     np.array([[-2, -1, 0],',
        '               [-1, 1, 1],',
        '               [0, 1, 2]], float)]',
        'k = K[{cekirdek:t}]',
        'o = cv2.filter2D(g, cv2.CV_64F, k,',
        '    borderType=cv2.BORDER_REFLECT_101)',
        's, c = {satir:t}, {sutun:t}',
        'print(o[s, c], o[0, c])',
        'b = np.clip(np.round(o), 0, 255)',
        'b = b.astype(np.uint8)',
        'print((o < 0).sum(), (o > 255).sum())',
      ],
      isaret: {
        goruntu: [4, 5],
        komsuluk: [16],
        'cekirdek-kutu': [6, 13],
        'cekirdek-keskin': [7, 8, 9, 13],
        'cekirdek-kabartma': [10, 11, 12, 13],
        carpim: [14],
        toplam: [17, 18],
        kaydir: [14],
        kenar: [15, 17],
        'cikti-kutu': [14, 18, 19],
        'cikti-keskin': [14, 18, 19],
        'cikti-kabartma': [14, 18, 19],
        tasma: [18, 20],
        ozet: [14],
      },
    },
  },
});
