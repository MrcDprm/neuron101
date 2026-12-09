import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { baytlar, girdi, ileri, softmax } from '@/lib/evrisimli.ts';
import { rakamAdres, resimYamasi } from '@/lib/evrisimli-sahnesi.ts';
import HOG_VERI from '@/lib/goru-hog.json';
import { hog, YON, type Hog } from '@/lib/goru.ts';
import { hogYamasi, kutuYamasi, type Yer } from '@/lib/goru-sahnesi.ts';
import { BOY, histogramYamasi, isiAdres, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';
import type { Resim } from '@/lib/goruntu.ts';
import { HOG_DOGRULUK, HOG_ISIKLAR, hogSkor, isikla, pikselSkor } from '@/lib/tespit.ts';

// HOG ile klasik tanıma: 16 × 16 bir deneme rakamının gradyanı, hücre histogramları, blok normalleştirmesi ve
// 324 sayılık özellik vektörü; sonra aynı doğrusal sınıflayıcı HOG'da ve ham piksellerde, 10. ünitenin
// evrişimli ağıyla birlikte, ışığı değiştirilmiş rakamda. Varsayılan 7 ve ışık düzeyi 2: HOG rakamı yine bilir,
// ham piksel sınıflayıcısı ve evrişimli ağ yanılır. Sınıflayıcılar yalnızca 4 piksellik hücrelerle eğitildi;
// hücre girdisi çiçeği ve özellik boyunu değiştirir, skorlar her zaman 4 piksellik hücrelerden gelir.
const VARSAYILAN = { rakam: 7, hucre: 4, isik: 2 } as const;
const N = 16;
const OLCEK = BOY / N;
const SOL: Yer = { x: YER.sol.x, y: YER.sol.y, olcek: OLCEK };
const SAG: Yer = { x: YER.sag.x, y: YER.sag.y, olcek: OLCEK };
const resim = (v: readonly number[]): Resim => ({ n: N, m: N, v: [...v] });
const enBuyugu = (v: readonly number[]) => v.indexOf(Math.max(...v));

// Örnekler: her rakamdan 5 deneme rakamı, rakam sırasıyla. Her rakam için üç sınıflayıcının da beyaz kağıtta
// doğru bildiği ilk örnek seçilir; böylece sonraki fark yalnızca ışıktan gelir.
const BAYT = baytlar(HOG_VERI.ornekler);
const ORNEK_SAYISI = 5;
const ornekBayt = (i: number) => BAYT.slice(i * N * N, (i + 1) * N * N);

function siniflar(bayt: readonly number[]) {
  const hogP = softmax(hogSkor(hog(resim(bayt), 4, 2).ozellik));
  const pikP = softmax(pikselSkor(bayt));
  const cnnP = ileri(girdi(bayt)).olasilik;
  return { hogP, pikP, cnnP, hogT: enBuyugu(hogP), pikT: enBuyugu(pikP), cnnT: enBuyugu(cnnP) };
}

export const SIRA: readonly number[] = Array.from({ length: 10 }, (_, r) => {
  const k = Array.from({ length: ORNEK_SAYISI }, (__, i) => i).find((i) => {
    const s = siniflar(ornekBayt(r * ORNEK_SAYISI + i));
    return s.hogT === r && s.pikT === r && s.cnnT === r;
  });
  return k ?? 0;
});
export const ORNEKLER: readonly number[][] = SIRA.map((k, r) => ornekBayt(r * ORNEK_SAYISI + k));

// İki vektör arasındaki açının kosinüsü: 1 aynı yön.
function benzerlik(a: readonly number[], b: readonly number[]) {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  a.forEach((x, i) => {
    ab += x * b[i]!;
    aa += x * x;
    bb += b[i]! * b[i]!;
  });
  return ab / Math.sqrt(aa * bb);
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const rakam = Math.min(9, Math.max(0, Math.round(g['rakam'] ?? VARSAYILAN.rakam)));
  const hucre = Math.round((g['hucre'] ?? VARSAYILAN.hucre) / 4) >= 2 ? 8 : 4;
  const isik = Math.min(HOG_ISIKLAR.length - 1, Math.max(0, Math.round(g['isik'] ?? VARSAYILAN.isik)));
  const bayt = ORNEKLER[rakam]!;
  const isikli = isikla(bayt, isik);
  const h = hog(resim(bayt), hucre);
  const hIsikli = hog(resim(isikli), hucre);
  const hs = h.hucreSatir;
  // Seçili hücre: gradyanı en güçlü hücre; blok onu içine alan, sol üst köşesi ızgarada kalan 2 × 2 hücre.
  const toplam = Array.from({ length: hs * hs }, (_, c) => h.hucreler.slice(c * YON, (c + 1) * YON).reduce((t, x) => t + x, 0));
  const vurgu = enBuyugu(toplam);
  const [vs, vc] = [Math.floor(vurgu / hs), vurgu % hs];
  const [bs, bc] = [Math.min(vs, hs - 2), Math.min(vc, hs - 2)];
  const bloklar = (hs - 1) * (hs - 1);
  const blokSira = bs * (hs - 1) + bc;
  const blokHam: number[] = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) blokHam.push(...h.hucreler.slice(((bs + i) * hs + bc + j) * YON, ((bs + i) * hs + bc + j + 1) * YON));
  const norm = Math.sqrt(blokHam.reduce((t, x) => t + x * x, 0) + 1e-10);
  const secili = h.hucreler.slice(vurgu * YON, (vurgu + 1) * YON);
  const tepe = enBuyugu(secili);
  const beyaz = siniflar(bayt);
  const isikta = siniflar(isikli);
  return {
    rakam,
    hucre,
    isik,
    bayt,
    isikli,
    h,
    hIsikli,
    hs,
    vurgu,
    blok: [bc * hucre, bs * hucre, (bc + 2) * hucre, (bs + 2) * hucre] as const,
    bloklar,
    blokVektor: h.ozellik.slice(blokSira * 4 * YON, (blokSira + 1) * 4 * YON),
    norm,
    secili,
    tepe,
    hucreKutusu: [vc * hucre, vs * hucre, (vc + 1) * hucre, (vs + 1) * hucre] as const,
    hogBenzer: benzerlik(h.ozellik, hIsikli.ozellik),
    pikselBenzer: benzerlik(bayt, isikli),
    beyaz,
    isikta,
  };
}

// Sol yarıdaki histogram: seçili hücrenin 9 yönü, bloğun 36 sayısı ya da bütün özellik vektörü.
const HIST = { x: YER.sol.x, y: 70, w: BOY, h: 160 } as const;
// Sınıf olasılıkları sağda, 0'dan 9'a.
const CUBUK = { x: 336, y: 60, aralik: 22, uzunluk: 140 } as const;
// Doğruluk grafiği: beş ışık düzeyi. Çubuk HOG, kırmızı eğri evrişimli ağ, kesikli mavi eğri ham piksel.
const GRAFIK = { x: 60, y: 70, w: 440, h: 170 } as const;
const duzeyX = (i: number) => GRAFIK.x + ((i + 0.5) * GRAFIK.w) / HOG_ISIKLAR.length;
// Histogram çubukları aralıksız çizer; her düzey 5 dilime bölünür ve yalnızca ortadaki dilim dolu olur. Böylece
// HOG çubukları ince ve ayrı durur, ortaları eğri noktalarıyla ve düzey yazılarıyla aynı x'tedir:
// (5i + 2,5) × w / 25 = (i + 0,5) × w / 5.
const DILIM = 5;
const ORTA_DILIM = 2;
const dilimli = (v: readonly number[]) => v.flatMap((x) => Array.from({ length: DILIM }, (_, k) => (k === ORTA_DILIM ? x : 0)));
const yuzde = (x: number) => Number((100 * x).toFixed(1));

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const [kagit, fark] = HOG_ISIKLAR[h.isik]!;
  const son = HOG_ISIKLAR.length - 1;
  const deger = {
    rakam: h.rakam,
    hucre: h.hucre,
    isik: h.isik,
    hs: h.hs,
    pikselSayisi: h.hucre * h.hucre,
    boyut: h.h.ozellik.length,
    bloklar: h.bloklar,
    tepeA: 20 * h.tepe,
    tepeB: 20 * (h.tepe + 1),
    norm: h.norm,
    kagit: Math.round(255 * kagit),
    kalem: Math.round(255 * (kagit + fark)),
    hogBenzer: h.hogBenzer,
    pikselBenzer: h.pikselBenzer,
    hogT0: h.beyaz.hogT,
    hogY0: 100 * h.beyaz.hogP[h.beyaz.hogT]!,
    hogT: h.isikta.hogT,
    pikT: h.isikta.pikT,
    cnnT: h.isikta.cnnT,
    hog0Y: yuzde(HOG_DOGRULUK.hog[0]!),
    hogSonY: yuzde(HOG_DOGRULUK.hog[son]!),
    pik0Y: yuzde(HOG_DOGRULUK.piksel[0]!),
    pikSonY: yuzde(HOG_DOGRULUK.piksel[son]!),
    cnn0Y: yuzde(HOG_DOGRULUK.cnn[0]!),
    cnnSonY: yuzde(HOG_DOGRULUK.cnn[son]!),
    hogDY: yuzde(HOG_DOGRULUK.hog[h.isik]!),
    pikDY: yuzde(HOG_DOGRULUK.piksel[h.isik]!),
    cnnDY: yuzde(HOG_DOGRULUK.cnn[h.isik]!),
  };
  const hesap = { ozellikSayisi: h.h.ozellik.length, hogSonuc: h.isikta.hogT, pikselSonuc: h.isikta.pikT, agSonuc: h.isikta.cnnT };
  const alt = (anahtar: string, y = 300) => yazi('alt', 280, anahtar, y);
  const cicek = (ad: string, r: Hog, vurgu = -1) => hogYamasi(ad, r, { x: YER.sag.x, y: YER.sag.y, h: BOY / r.hucreSutun }, vurgu);
  const hist = (v: readonly number[]) => histogramYamasi('sol', v, { yer: HIST });
  const cubuklar: StatePatch = Object.fromEntries(
    h.beyaz.hogP.map((p, i) => [`cubuk-${i}`, { x: CUBUK.x, y: CUBUK.y + i * CUBUK.aralik, uzunluk: CUBUK.uzunluk, deger: p, etiket: String(i), vurgu: i === h.beyaz.hogT ? 1 : 0 }]),
  );
  const cubukSil: StatePatch = Object.fromEntries(h.beyaz.hogP.map((_, i) => [`cubuk-${i}`, null]));
  const sonucYazisi = (ad: string, tahmin: number, y: number) => yazi(ad, ORTA.sag, `${ad}${tahmin === h.rakam ? 'Dogru' : 'Yanlis'}`, y);
  const grafik = (() => {
    const p = histogramYamasi('grafik', dilimli(HOG_DOGRULUK.hog), { yer: GRAFIK, tavan: 1, esik: DILIM * h.isik + ORTA_DILIM, cizgi: HOG_DOGRULUK.cnn });
    return { 'histogram-grafik': { ...p['histogram-grafik'], cizgi2: HOG_DOGRULUK.piksel.map((v) => Number(v.toFixed(3))).join(',') } };
  })();

  const steps: Step[] = [
    {
      id: 'rakam',
      duration: 800,
      patch: { ...resimYamasi('sol', SOL.x, SOL.y, BOY, rakamAdres(h.bayt)), ...yazi('sol', ORTA.sol, 'rakam') },
    },
    {
      id: 'gradyan',
      duration: 1000,
      patch: { ...resimYamasi('sag', SAG.x, SAG.y, BOY, isiAdres({ n: N, m: N, v: h.h.buyukluk })), ...yazi('sag', ORTA.sag, 'gradyan'), ...alt('gradyanAlt') },
    },
    {
      id: 'hucre',
      duration: 1100,
      patch: {
        'resim-sag': null,
        ...cicek('cicek', h.h, h.vurgu),
        ...kutuYamasi('hucre', h.hucreKutusu, SOL, 'oneri'),
        ...yazi('sag', ORTA.sag, 'cicek'),
        ...alt('hucreAlt'),
      },
    },
    {
      id: 'histogram',
      duration: 1100,
      patch: {
        'resim-sol': null,
        'kutu-hucre': null,
        ...hist(h.secili),
        ...yazi('sol', ORTA.sol, 'histogram'),
        ...yazi('x0', HIST.x + 12, '0°', HIST.y + HIST.h + 22),
        ...yazi('x1', HIST.x + HIST.w - 16, '180°', HIST.y + HIST.h + 22),
        ...alt('histogramAlt'),
      },
    },
    {
      id: 'blok',
      duration: 1100,
      patch: {
        'yazi-x0': null,
        'yazi-x1': null,
        ...hist(h.blokVektor),
        ...kutuYamasi('blok', h.blok, SAG, 'gercek'),
        ...yazi('sol', ORTA.sol, 'blok'),
        ...alt('blokAlt'),
      },
    },
    {
      id: h.hucre === 4 ? 'ozellik' : 'ozellik-buyuk',
      duration: 1100,
      patch: { 'kutu-blok': null, ...hist(h.h.ozellik), ...yazi('sol', ORTA.sol, 'ozellik'), ...alt('ozellikAlt') },
    },
    {
      id: 'skor',
      duration: 1100,
      patch: {
        'histogram-sol': null,
        'hog-cicek': null,
        ...resimYamasi('sol', SOL.x, SOL.y, BOY, rakamAdres(h.bayt)),
        ...cubuklar,
        ...yazi('sol', ORTA.sol, 'rakam'),
        ...yazi('sag', ORTA.sag, 'skorBaslik'),
        ...alt('skorAlt'),
      },
    },
    {
      id: h.isik > 0 ? 'isik' : 'isik-yok',
      duration: 1100,
      patch: {
        ...cubukSil,
        ...resimYamasi('sol', SOL.x, SOL.y, BOY, rakamAdres(h.isikli)),
        ...cicek('cicek', h.hIsikli),
        ...yazi('sol', ORTA.sol, 'isikli'),
        ...yazi('sag', ORTA.sag, 'cicekIsikli'),
        ...alt('isikAlt'),
      },
    },
    {
      id: h.isik > 0 ? 'karsilastirma' : 'karsilastirma-beyaz',
      duration: 1200,
      patch: {
        'hog-cicek': null,
        ...yazi('sag', ORTA.sag, 'ucSiniflayici'),
        ...sonucYazisi('hog', h.isikta.hogT, 110),
        ...sonucYazisi('piksel', h.isikta.pikT, 150),
        ...sonucYazisi('ag', h.isikta.cnnT, 190),
        ...alt('dogruCevap'),
      },
    },
    {
      id: 'dogruluk',
      duration: 1200,
      patch: {
        'resim-sol': null,
        'yazi-sol': null,
        'yazi-sag': null,
        'yazi-hog': null,
        'yazi-piksel': null,
        'yazi-ag': null,
        ...grafik,
        ...Object.fromEntries(HOG_ISIKLAR.flatMap((_, i) => Object.entries(yazi(`d${i}`, duzeyX(i), String(i), GRAFIK.y + GRAFIK.h + 22)))),
        ...yazi('y1', 44, '1', GRAFIK.y + 6),
        ...yazi('y0', 44, '0', GRAFIK.y + GRAFIK.h + 6),
        ...yazi('baslik', 280, 'grafikBaslik'),
        ...alt('lejant'),
        ...yazi('lejant2', 280, 'lejant2', 326),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'bilgisayarli-goru',
  slug: 'hog',
  sira: 2,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/kenar-bulma', 'sinir-agi/softmax'],
  ilgili: ['evrisimli-aglar/veri-artirma', 'evrisimli-aglar/katmanlar-ne-gorur', 'goruntu-isleme/histogram', 'bilgisayarli-goru/iou'],
  girdiler: [
    { id: 'rakam', min: 0, max: 9, adim: 1, varsayilan: VARSAYILAN.rakam },
    { id: 'hucre', min: 4, max: 8, adim: 4, varsayilan: VARSAYILAN.hucre },
    { id: 'isik', min: 0, max: HOG_ISIKLAR.length - 1, adim: 1, varsayilan: VARSAYILAN.isik },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      const t = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
      return [h.hs, h.h.ozellik.length, t(h.h.hucreler), t(h.h.ozellik), h.hogBenzer, h.pikselBenzer, h.isikta.hogT, h.isikta.hogP[h.isikta.hogT]!, h.isikta.pikT, h.isikta.pikP[h.isikta.pikT]!];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'def norm(z):',
        '    z = z / np.sqrt(z @ z + 1e-10)',
        '    z = np.minimum(z, 0.2)',
        '    return z / np.sqrt(z @ z + 1e-10)',
        '',
        'def hog(x, c=4, b=2):',
        '    gx = np.zeros_like(x)',
        '    gy = np.zeros_like(x)',
        '    gx[:, 1:-1] = x[:, 2:] - x[:, :-2]',
        '    gy[1:-1] = x[2:] - x[:-2]',
        '    m = np.hypot(gx, gy)',
        '    a = np.degrees(np.arctan2(gy, gx))',
        '    k = (a % 180 // 20).astype(int)',
        '    n = len(x) // c',
        '    t = n * c',
        '    H = np.zeros((n, n, 9))',
        '    for y in range(9):',
        '        w = (m * (k == y))[:t, :t]',
        '        w = w.reshape(n, c, n, c)',
        '        H[..., y] = w.mean((1, 3))',
        '    s = n - b + 1',
        '    v = [norm(H[i:i+b, j:j+b].ravel())',
        '         for i in range(s)',
        '         for j in range(s)]',
        '    return H, np.concatenate(v)',
        '',
        'b = np.array(rakam({rakam:t}), float)',
        'kagit, fark = ISIK[{isik:t}]',
        'b = np.round(255 * (kagit +',
        '                   fark * (b / 255)))',
        'H, v = hog(b / 255, {hucre:t})',
        'print(H.shape, v.shape)',
        '_, v4 = hog(b / 255)',
        'z = np.array(WH) @ v4 + BH',
        'p = np.exp(z - z.max())',
        'print(p.argmax(), p.max() / p.sum())',
        'zp = np.array(WP) @ (b.ravel() / 255)',
        'print((zp + BP).argmax())',
      ],
      isaret: {
        rakam: [29],
        gradyan: [9, 10, 11, 12, 13, 14],
        hucre: [16, 17, 18],
        histogram: [15, 19, 20, 21, 22],
        blok: [3, 4, 5, 6, 24],
        ozellik: [23, 24, 25, 26, 27, 33, 34],
        'ozellik-buyuk': [33, 34],
        skor: [35, 36, 37, 38],
        isik: [30, 31, 32],
        'isik-yok': [30, 31, 32],
        karsilastirma: [36, 38, 39, 40],
        'karsilastirma-beyaz': [36, 38, 39, 40],
        dogruluk: [30, 31, 32],
        ozet: [8, 27],
      },
    },
    kutuphane: {
      kutuphane: 'scikit-image',
      satirlar: [
        'import numpy as np',
        'from skimage.feature import hog',
        '',
        'b = np.array(rakam({rakam:t}), float)',
        'kagit, fark = ISIK[{isik:t}]',
        'b = np.round(255 * (kagit +',
        '                   fark * (b / 255)))',
        'x = b / 255',
        'v, im = hog(x, orientations=9,',
        '    pixels_per_cell=({hucre:t}, {hucre:t}),',
        '    cells_per_block=(2, 2),',
        '    block_norm="L2-Hys",',
        '    visualize=True)',
        'print(v.shape)',
        'v4 = hog(x, orientations=9,',
        '    pixels_per_cell=(4, 4),',
        '    cells_per_block=(2, 2),',
        '    block_norm="L2-Hys")',
        'W = np.array(WH).reshape(10, -1)',
        'z = W @ v4 + np.array(BH)',
        'print(z.argmax())',
      ],
      isaret: {
        rakam: [4],
        gradyan: [9],
        hucre: [9, 10],
        histogram: [9, 10, 13],
        blok: [11, 12],
        ozellik: [9, 14],
        'ozellik-buyuk': [10, 14, 16],
        skor: [15, 16, 17, 18, 19, 20, 21],
        isik: [5, 6, 7],
        'isik-yok': [5, 6, 7],
        karsilastirma: [19, 20, 21],
        'karsilastirma-beyaz': [19, 20, 21],
        dogruluk: [5, 6, 7],
        ozet: [2, 9],
      },
    },
  },
});
