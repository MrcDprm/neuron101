import type { Step } from '@root101/cekirdek';
import { konuTanimla, yamaBirlestir, type Uretim } from '@/lib/konu.ts';
import { bayt, bayta, gaussCekirdegi, gaussFiltre, gaussGurultu, GRI, kutuFiltre, medyanFiltre, N, tuzBiber, type Resim } from '@/lib/goruntu.ts';
import { buyutec, griAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Yumuşatma: kutu, Gauss ve medyan aynı gürültülü görüntüde. Gürültü sitenin tohumlu üreteciyle üretilir ve
// testlerdeki OpenCV karşılaştırmasıyla aynıdır: Gauss gürültüsü σ = 20, tuz biber yüzde 10, tohum 3. Kutu ve
// Gauss float64 görüntüde, kenarda yansıtmayla; medyan 8 bitlik görüntüde, kenar pikselini tekrarlayarak.
// Çekirdek boyu en çok 7: σ verilmeyen Gauss'ta OpenCV 4 yalnızca 7'ye kadar, OpenCV 5 ise 9'a kadar sabit tablo
// kullanır; 9 ve üstünde sonuç sürüme göre değişirdi.
const VARSAYILAN = { filtre: 1, k: 5, gurultu: 1 } as const;
const SIGMA = 20;
const ORAN = 0.1;
const TOHUM = 3;
const FILTRELER = ['kutu', 'gauss', 'medyan'] as const;
const GURULTULER = ['gauss', 'tuz'] as const;

// Büyütecin ortası: dondurmanın sol kenarı. 19. ve 20. sütun arasında dikey bir kenar var; kenar farkı 22. ile 31.
// satırlar boyunca bu iki sütunun ortalama farkıdır.
const P = { satir: 26, sutun: 20 } as const;
const KENAR_SATIRLARI = Array.from({ length: 10 }, (_, i) => 22 + i);
const BUYUK = 9;
const HUCRE = 22;
const BUYUTEC_YER = { x: 336, y: 62 } as const;
const ORTA_BUYUTEC = BUYUTEC_YER.x + (BUYUK * HUCRE) / 2;
const KUCUK = 160;
const KUCUK_X = [24, 200, 376] as const;
const KUCUK_Y = 64;

const ortalamaFark = (r: Resim) => {
  let t = 0;
  r.v.forEach((x, i) => (t += Math.abs(x - GRI.v[i]!)));
  return t / r.v.length;
};
const kenarFarki = (r: Resim) => {
  let t = 0;
  for (const a of KENAR_SATIRLARI) t += r.v[a * N + P.sutun - 1]! - r.v[a * N + P.sutun]!;
  return t / KENAR_SATIRLARI.length;
};

export function hesapla(g: Readonly<Record<string, number>>) {
  const filtre = Math.min(2, Math.max(0, Math.round(g['filtre'] ?? VARSAYILAN.filtre)));
  const k = Math.min(7, Math.max(3, 2 * Math.round(((g['k'] ?? VARSAYILAN.k) - 1) / 2) + 1));
  const gurultu = Math.min(1, Math.max(0, Math.round(g['gurultu'] ?? VARSAYILAN.gurultu)));
  const gurultulu = gurultu === 0 ? gaussGurultu(GRI, SIGMA, TOHUM) : tuzBiber(GRI, ORAN, TOHUM);
  const ham = [kutuFiltre(gurultulu, k), gaussFiltre(gurultulu, k), medyanFiltre(gurultulu, k)];
  const sonuclar = ham.map(bayta);
  const w = gaussCekirdegi(k);
  return {
    filtre,
    k,
    gurultu,
    gurultulu,
    sonuc: sonuclar[filtre]!,
    sonuclar,
    adet: k * k,
    bozuk: gurultulu.v.filter((x, i) => x !== GRI.v[i]).length,
    merkez: ham[filtre]!.v[P.satir * N + P.sutun]!,
    wMerkez: w[(k - 1) / 2]!,
    wUc: w[0]!,
    hataGurultu: ortalamaFark(gurultulu),
    hatalar: sonuclar.map(ortalamaFark),
    kenarOzgun: kenarFarki(GRI),
    kenarlar: sonuclar.map(kenarFarki),
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const ad = FILTRELER[h.filtre]!;
  const deger = {
    k: h.k,
    adet: h.adet,
    bozuk: h.bozuk,
    // Sahnede ve panelde çıktı 8 bite yuvarlanmış haliyle görünür.
    merkez: bayt(h.merkez),
    wMerkez: h.wMerkez,
    wUc: h.wUc,
    hataGurultu: h.hataGurultu,
    hataSonuc: h.hatalar[h.filtre]!,
    hataKutu: h.hatalar[0]!,
    hataGauss: h.hatalar[1]!,
    hataMedyan: h.hatalar[2]!,
    kenarOzgun: h.kenarOzgun,
    kenarSonuc: h.kenarlar[h.filtre]!,
    kenarKutu: h.kenarlar[0]!,
    kenarGauss: h.kenarlar[1]!,
    kenarMedyan: h.kenarlar[2]!,
  };
  const yari = (BUYUK - 1) / 2;
  const kare = (r: Resim) => buyutec(r, P.satir, P.sutun, { k: BUYUK, yer: BUYUTEC_YER, h: HUCRE, vurgu: (BUYUK * BUYUK - 1) / 2 });
  const pencere = { 'kutu-pencere': { x: BUYUTEC_YER.x + (yari - (h.k - 1) / 2) * HUCRE, y: BUYUTEC_YER.y + (yari - (h.k - 1) / 2) * HUCRE, w: h.k * HUCRE, h: h.k * HUCRE } };
  const kucukler = FILTRELER.map((f, i) => ({
    ...resim(`k${i}`, { x: KUCUK_X[i]!, y: KUCUK_Y }, griAdres(h.sonuclar[i]!), { w: KUCUK, h: KUCUK }),
    ...yazi(`k${i}`, KUCUK_X[i]! + KUCUK / 2, f),
    ...yazi(`h${i}`, KUCUK_X[i]! + KUCUK / 2, `hata${f[0]!.toUpperCase()}${f.slice(1)}`, KUCUK_Y + KUCUK + 26),
  }));
  const steps: Step[] = [
    {
      id: `gurultu-${GURULTULER[h.gurultu]!}`,
      duration: 900,
      patch: {
        ...resim('sol', YER.sol, griAdres(GRI)),
        ...yazi('sol', ORTA.sol, 'ozgun'),
        ...resim('sag', YER.sag, griAdres(h.gurultulu)),
        ...yazi('sag', ORTA.sag, 'gurultulu'),
      },
    },
    {
      id: 'pencere',
      duration: 1000,
      patch: {
        'resim-sag': null,
        ...resim('sol', YER.sol, griAdres(h.gurultulu)),
        ...yazi('sol', ORTA.sol, 'gurultulu'),
        ...kare(h.gurultulu),
        ...pencere,
        ...yazi('sag', ORTA_BUYUTEC, 'buyutec'),
      },
    },
    { id: `filtre-${ad}`, duration: 1000, patch: yazi('merkez', ORTA_BUYUTEC, 'merkez', BUYUTEC_YER.y + BUYUK * HUCRE + 26) },
    {
      id: 'sonuc',
      duration: 1000,
      patch: {
        'izgara-buyutec': null,
        buyutec: null,
        'kutu-pencere': null,
        'yazi-merkez': null,
        ...resim('sag', YER.sag, griAdres(h.sonuc)),
        ...yazi('sag', ORTA.sag, `baslik-${ad}`),
      },
    },
    {
      // Medyanın kenarı koruması tuz biber gürültüsünde geçerlidir; Gauss gürültüsünde metin başkadır.
      id: ad === 'medyan' && h.gurultu === 0 ? 'yakindan-medyan-gauss' : `yakindan-${ad}`,
      duration: 1000,
      patch: yamaBirlestir(
        { 'resim-sag': null },
        resim('sol', YER.sol, griAdres(h.sonuc)),
        yazi('sol', ORTA.sol, `baslik-${ad}`),
        kare(h.sonuc),
        yazi('sag', ORTA_BUYUTEC, 'suzulmus'),
      ),
    },
    {
      id: `karsilastir-${GURULTULER[h.gurultu]!}`,
      duration: 1100,
      patch: {
        'resim-sol': null,
        'yazi-sol': null,
        'yazi-sag': null,
        'izgara-buyutec': null,
        buyutec: null,
        ...Object.assign({}, ...kucukler),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap: {} }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'yumusatma',
  sira: 8,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/evrisim'],
  ilgili: ['goruntu-isleme/canny', 'goruntu-isleme/fourier', 'goruntu-isleme/morfoloji'],
  girdiler: [
    { id: 'filtre', min: 0, max: 2, adim: 1, varsayilan: VARSAYILAN.filtre },
    { id: 'k', min: 3, max: 7, adim: 2, varsayilan: VARSAYILAN.k },
    { id: 'gurultu', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.gurultu },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.bozuk, h.hataGurultu, h.merkez, ...h.hatalar, h.kenarOzgun, ...h.kenarlar];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        '# GURULTULU defterin ilk hücresinde',
        'x = np.array(GURULTULU[{gurultu:t}])',
        'x = x.reshape(64, 64).astype(float)',
        'f, k = {filtre:t}, {k:t}',
        'w = np.ones(k) / k',
        "# σ verilmezse OpenCV'nin tablosu",
        'T = {3: [1, 2, 1], 5: [1, 4, 6, 4, 1],',
        '     7: [1, 3.5, 7, 9, 7, 3.5, 1]}',
        'if f == 1:',
        '    w = np.array(T[k]) / sum(T[k])',
        'kip = "edge" if f == 2 else "reflect"',
        'p = np.pad(x, k // 2, mode=kip)',
        'y = np.zeros_like(x)',
        'for a in range(64):',
        '    for b in range(64):',
        '        q = p[a:a + k, b:b + k]',
        '        y[a, b] = w @ q @ w',
        '        if f == 2:',
        '            y[a, b] = np.median(q)',
        'y = np.clip(np.round(y), 0, 255)',
        'g = np.array(GRI).reshape(64, 64)',
        'print(np.abs(y - g).mean())',
        'print(y[26, 20])',
      ],
      isaret: {
        'gurultu-gauss': [3, 4, 5],
        'gurultu-tuz': [3, 4, 5],
        pencere: [6, 14, 18],
        'filtre-kutu': [7, 19],
        'filtre-gauss': [8, 9, 10, 11, 12, 19],
        'filtre-medyan': [13, 20, 21],
        sonuc: [16, 17, 22, 24],
        'yakindan-kutu': [19],
        'yakindan-gauss': [19],
        'yakindan-medyan': [21],
        'yakindan-medyan-gauss': [21],
        'karsilastir-gauss': [24],
        'karsilastir-tuz': [24],
        ozet: [19, 21],
      },
    },
    kutuphane: {
      kutuphane: 'OpenCV',
      satirlar: [
        'import cv2',
        'import numpy as np',
        '',
        'x = np.array(GURULTULU[{gurultu:t}])',
        'x = x.reshape(64, 64).astype(np.uint8)',
        'xf = x.astype(np.float64)',
        'k = {k:t}',
        'y = [cv2.blur(xf, (k, k)),',
        '     cv2.GaussianBlur(xf, (k, k), 0),',
        '     cv2.medianBlur(x, k)][{filtre:t}]',
        'y = np.clip(np.round(y), 0, 255)',
        'g = np.array(GRI).reshape(64, 64)',
        'print(np.abs(y - g).mean())',
        'print(y[26, 20])',
      ],
      isaret: {
        'gurultu-gauss': [4, 5],
        'gurultu-tuz': [4, 5],
        pencere: [7],
        'filtre-kutu': [8, 14],
        'filtre-gauss': [9, 14],
        'filtre-medyan': [10, 14],
        sonuc: [11, 13],
        'yakindan-kutu': [8],
        'yakindan-gauss': [9],
        'yakindan-medyan': [10],
        'yakindan-medyan-gauss': [10],
        'karsilastir-gauss': [8, 9, 10, 13],
        'karsilastir-tuz': [8, 9, 10, 13],
        ozet: [8, 9, 10],
      },
    },
  },
});
