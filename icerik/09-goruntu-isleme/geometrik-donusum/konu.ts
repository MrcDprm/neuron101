import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { afinUygula, bayta, bolge, donmeMatrisi, GRI, N, tersAfin, yuvarla, type Matris23, type Resim } from '@/lib/goruntu.ts';
import { BOY, buyutec, BUYUTEC, griAdres, maskeAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Döndürme ve ölçekleme bir 2 × 3 matristir; üçüncü satırı 0, 0, 1 olan 3 × 3 matrisin üstü. Girdi pikselleri ileri
// itilirse çıktıda delik kalır. warpAffine bunun yerine ters eşleme yapar: her çıktı pikseli için girdide nereye
// bakılacağını ters matrisle bulur, oradaki değeri en yakın komşuyla ya da dört komşunun çift doğrusal karışımıyla alır.
// Döndürme merkezi görüntünün ortası, (31,5; 31,5).
const VARSAYILAN = { aci: 30, olcek: 1.25, yontem: 0 } as const;
const MERKEZ = (N - 1) / 2;
// Ters eşlemesi gösterilen çıktı pikseli: x sütun, y satır.
const CIKTI = { sutun: 40, satir: 20 } as const;
const OLCEK = BOY / N;
const izgaraX = BUYUTEC.x + (7 * BUYUTEC.h) / 2;

// İleri eşleme: her girdi pikseli matrisle taşınır ve en yakın çıktı pikseline yazılır. Hiç yazılmayan, ama ters
// eşlemeyle girdinin içine düşen çıktı pikseli deliktir.
function ileriEsle(r: Resim, M: Matris23) {
  const v = new Array<number>(r.n * r.m).fill(0);
  const yazildi = new Array<boolean>(r.n * r.m).fill(false);
  for (let y = 0; y < r.m; y++) for (let x = 0; x < r.n; x++) {
    const [X, Y] = [yuvarla(M[0] * x + M[1] * y + M[2]), yuvarla(M[3] * x + M[4] * y + M[5])];
    if (X >= 0 && X < r.n && Y >= 0 && Y < r.m) {
      v[Y * r.n + X] = r.v[y * r.n + x]!;
      yazildi[Y * r.n + X] = true;
    }
  }
  const iM = tersAfin(M);
  const delik = yazildi.map((w, i) => {
    const [x, y] = [i % r.n, Math.floor(i / r.n)];
    const [sx, sy] = [iM[0] * x + iM[1] * y + iM[2], iM[3] * x + iM[4] * y + iM[5]];
    return !w && sx >= 0 && sx <= r.n - 1 && sy >= 0 && sy <= r.m - 1 ? 1 : 0;
  });
  return { resim: { ...r, v }, delik };
}

const toplam = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);

export function hesapla(g: Readonly<Record<string, number>>) {
  const aci = Math.min(180, Math.max(-180, g['aci'] ?? VARSAYILAN.aci));
  const olcek = Math.min(2, Math.max(0.5, g['olcek'] ?? VARSAYILAN.olcek));
  const yontem = Math.round(g['yontem'] ?? VARSAYILAN.yontem) === 1 ? 1 : 0;
  const M = donmeMatrisi(MERKEZ, MERKEZ, aci, olcek);
  const iM = tersAfin(M);
  const yakin = afinUygula(GRI, M, 'yakin');
  const dogrusal = afinUygula(GRI, M, 'dogrusal');
  const ileri = ileriEsle(GRI, M);
  const [x, y] = [CIKTI.sutun, CIKTI.satir];
  return {
    aci,
    olcek,
    yontem,
    M,
    yakin,
    dogrusal,
    sonuc: yontem === 1 ? dogrusal : yakin,
    ileri,
    delik: toplam(ileri.delik),
    kx: iM[0] * x + iM[1] * y + iM[2],
    ky: iM[3] * x + iM[4] * y + iM[5],
  };
}

// Kesikli kutu: (x, y) piksel merkezi çevresinde 3 piksellik kare.
const kutu = (ad: string, yer: { x: number; y: number }, x: number, y: number) => ({
  [`kutu-${ad}`]: { x: yer.x + (x - 1) * OLCEK, y: yer.y + (y - 1) * OLCEK, w: 3 * OLCEK, h: 3 * OLCEK },
});

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const [m0, m1, m2, m3, m4, m5] = h.M;
  const deger = { aci: h.aci, olcek: h.olcek, m0, m1, m2, m3, m4, m5, sutun: CIKTI.sutun, satir: CIKTI.satir, kx: h.kx, ky: h.ky };
  const hesap = { delik: h.delik };
  const sonucBayt = bayta(h.sonuc);
  const steps: Step[] = [
    { id: 'goruntu', duration: 800, patch: { ...resim('sol', YER.sol, griAdres(GRI)), ...yazi('sol', ORTA.sol, 'girdi') } },
    {
      id: 'matris',
      duration: 1000,
      patch: {
        ...yazi('sag', ORTA.sag, 'matris'),
        ...yazi('m1', ORTA.sag, 'satir1', 130),
        ...yazi('m2', ORTA.sag, 'satir2', 160),
        ...yazi('m3', ORTA.sag, 'satir3', 190),
        ...yazi('alt', ORTA.sag, 'aciOlcek', 300),
      },
    },
    {
      // Ölçek 0,5 ya da dik açılı döndürmede taşınan noktalar ızgaraya oturur ve delik kalmaz; metin ayrıdır.
      id: h.delik === 0 ? 'ileri-tam' : 'ileri',
      duration: 1000,
      patch: {
        'yazi-m1': null,
        'yazi-m2': null,
        'yazi-m3': null,
        ...resim('sag', YER.sag, maskeAdres(h.ileri.resim, h.ileri.delik)),
        ...yazi('sag', ORTA.sag, 'ileri'),
        ...yazi('alt', ORTA.sag, 'delik', 300),
      },
    },
    {
      id: 'ters',
      duration: 1100,
      patch: {
        ...resim('sag', YER.sag, griAdres(sonucBayt)),
        ...yazi('sag', ORTA.sag, h.yontem === 1 ? 'tersDogrusal' : 'tersYakin'),
        ...kutu('cikti', YER.sag, CIKTI.sutun, CIKTI.satir),
        ...kutu('kaynak', YER.sol, h.kx, h.ky),
        ...yazi('altSol', ORTA.sol, 'kaynak', 300),
        ...yazi('alt', ORTA.sag, 'cikti', 300),
      },
    },
    {
      id: 'aradeger',
      duration: 1100,
      patch: {
        'resim-sag': null,
        'kutu-cikti': null,
        'kutu-kaynak': null,
        'yazi-altSol': null,
        ...resim('sol', YER.sol, griAdres(sonucBayt)),
        ...yazi('sol', ORTA.sol, h.yontem === 1 ? 'tersDogrusal' : 'tersYakin'),
        ...buyutec(sonucBayt, CIKTI.satir, CIKTI.sutun),
        ...yazi('sag', izgaraX, 'buyutec'),
        ...yazi('alt', izgaraX, h.yontem === 1 ? 'karisim' : 'kopya', 290),
      },
    },
    {
      id: 'yanyana',
      duration: 1000,
      patch: {
        'izgara-buyutec': null,
        buyutec: null,
        ...resim('sol', YER.sol, griAdres(bayta(h.yakin))),
        ...yazi('sol', ORTA.sol, 'yakin'),
        ...resim('sag', YER.sag, griAdres(bayta(h.dogrusal))),
        ...yazi('sag', ORTA.sag, 'dogrusal'),
        ...yazi('altSol', ORTA.sol, 'kopya', 300),
        ...yazi('alt', ORTA.sag, 'karisim', 300),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'geometrik-donusum',
  sira: 4,
  sahne: { tur: 'piksel' },
  onKosul: ['matematik/matris-donusumu', 'goruntu-isleme/dijital-goruntu'],
  ilgili: ['goruntu-isleme/ornekleme', 'goruntu-isleme/evrisim'],
  girdiler: [
    { id: 'aci', min: -180, max: 180, adim: 15, varsayilan: VARSAYILAN.aci },
    { id: 'olcek', min: 0.5, max: 2, adim: 0.25, varsayilan: VARSAYILAN.olcek },
    { id: 'yontem', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.yontem },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [...h.M, toplam(h.yakin.v), toplam(h.dogrusal.v), h.delik, h.kx, h.ky, ...bolge(h.sonuc, CIKTI.satir, CIKTI.sutun, 7)];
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
        'a = np.radians({aci})',
        'al = np.cos(a) * {olcek}',
        'be = np.sin(a) * {olcek}',
        'c = 31.5',
        'M = np.array([',
        '    [al, be, (1 - al) * c - be * c],',
        '    [-be, al, be * c + (1 - al) * c],',
        '    [0, 0, 1]])',
        'iM = np.linalg.inv(M)',
        '',
        'y, x = np.mgrid[0:64, 0:64]',
        'sx = iM[0, 0] * x + iM[0, 1] * y',
        'sx = sx + iM[0, 2]',
        'sy = iM[1, 0] * x + iM[1, 1] * y',
        'sy = sy + iM[1, 2]',
        'print(sx[20, 40], sy[20, 40])',
        '',
        'xi = np.floor(sx + 0.5).astype(int)',
        'yi = np.floor(sy + 0.5).astype(int)',
        'ic = (xi >= 0) & (xi < 64)',
        'ic &= (yi >= 0) & (yi < 64)',
        'yakin = np.zeros((64, 64))',
        'yakin[ic] = g[yi[ic], xi[ic]]',
      ],
      isaret: {
        goruntu: [3, 4],
        matris: [5, 6, 7, 8, 9, 10, 11, 12],
        ileri: [9, 10, 11],
        'ileri-tam': [9, 10, 11],
        ters: [13, 15, 16, 17, 18, 19, 20],
        aradeger: [22, 23, 26, 27],
        yanyana: [22, 23, 27],
        ozet: [13, 27],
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
        'g = g.astype(np.float64)',
        'M = cv2.getRotationMatrix2D(',
        '    (31.5, 31.5), {aci}, {olcek})',
        'print(M)',
        'iM = cv2.invertAffineTransform(M)',
        '',
        'yakin = cv2.warpAffine(',
        '    g, M, (64, 64),',
        '    flags=cv2.INTER_NEAREST)',
        'dogrusal = cv2.warpAffine(',
        '    g, M, (64, 64),',
        '    flags=cv2.INTER_LINEAR)',
        'print(iM @ [40, 20, 1])',
      ],
      isaret: {
        goruntu: [4, 5, 6],
        matris: [7, 8, 9],
        ileri: [7, 8],
        'ileri-tam': [7, 8],
        ters: [10, 18],
        aradeger: [12, 13, 14, 15, 16, 17],
        yanyana: [12, 15],
        ozet: [10, 12],
      },
    },
  },
});
