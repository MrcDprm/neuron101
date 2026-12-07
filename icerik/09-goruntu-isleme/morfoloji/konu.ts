import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { ac, asindir, type Bicim, bolge, genislet, IKILI, kapa, type Resim, yapiElemani } from '@/lib/goruntu.ts';
import { BUYUTEC, buyutec, griAdres, maskeAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Morfoloji ikili görüntüde şekille çalışır. Yapı elemanı her pikselin üstüne konur; aşındırma elemanın altındaki
// en küçük değeri, genişletme en büyük değeri alır. Açma önce aşındırır sonra genişletir ve küçük lekeleri siler;
// kapama önce genişletir sonra aşındırır ve küçük delikleri doldurur. islem: 0 aşındırma, 1 genişletme, 2 açma,
// 3 kapama. bicim: 0 kare, 1 artı, 2 elips.
const VARSAYILAN = { islem: 2, bicim: 0, k: 3 } as const;
const BICIMLER: readonly Bicim[] = ['kare', 'arti', 'elips'];
const ISLEMLER = ['asindirma', 'genisletme', 'acma', 'kapama'] as const;
// Her işlemin karşıtı: aşındırma ile genişletme, açma ile kapama.
const KARSI = [1, 0, 3, 2] as const;

// Büyütecin baktığı yerler: çevresindeki 7 × 7 bölgede başka beyaz pikseli olmayan tek bir leke ve çevresindeki
// 7 × 7 bölgede başka siyah pikseli olmayan tek bir delik. Aşındıran işlemler lekeye, genişleten işlemler deliğe bakar.
const LEKE = { satir: 12, sutun: 12 } as const;
const DELIK = { satir: 15, sutun: 31 } as const;

// Bağlı bileşenler: dört ya da sekiz komşulukla BFS. Her bileşenin piksel sayısı ve görüntünün kenarına değip
// değmediği döner.
function bilesenler(r: Resim, deger: number, sekiz: boolean) {
  const { n, m } = r;
  const gorulen = new Uint8Array(n * m);
  const komsu = sekiz ? [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] : [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const sonuc: { boy: number; kenar: boolean }[] = [];
  for (let s = 0; s < n * m; s++) {
    if (gorulen[s] || r.v[s] !== deger) continue;
    gorulen[s] = 1;
    const kuyruk = [s];
    let kenar = false;
    for (let q = 0; q < kuyruk.length; q++) {
      const [a, b] = [Math.floor(kuyruk[q]! / n), kuyruk[q]! % n];
      if (a === 0 || b === 0 || a === m - 1 || b === n - 1) kenar = true;
      for (const [da, db] of komsu) {
        const [c, d] = [a + da!, b + db!];
        if (c < 0 || c >= m || d < 0 || d >= n) continue;
        const j = c * n + d;
        if (gorulen[j] || r.v[j] !== deger) continue;
        gorulen[j] = 1;
        kuyruk.push(j);
      }
    }
    sonuc.push({ boy: kuyruk.length, kenar });
  }
  return sonuc;
}

// Leke: sekiz komşulukla beyaz bileşenler, en büyüğü olan siluet hariç. Delik: dört komşulukla siyah bileşenler,
// görüntünün kenarına değen arka plan hariç. Beyazda sekiz, siyahta dört komşuluk alınır ki çapraz duran iki
// piksel aynı anda hem beyazı hem siyahı birleştirmesin.
export function say(r: Resim) {
  const beyaz = r.v.filter((x) => x > 0).length;
  const leke = Math.max(0, bilesenler(r, 255, true).length - 1);
  const delik = bilesenler(r, 0, false).filter((b) => !b.kenar).length;
  return { beyaz, leke, delik };
}

const uygula = (islem: number, r: Resim, e: readonly number[], k: number) => [asindir, genislet, ac, kapa][islem]!(r, e, k);

export function hesapla(g: Readonly<Record<string, number>>) {
  const islem = Math.min(3, Math.max(0, Math.round(g['islem'] ?? VARSAYILAN.islem)));
  const bicim = Math.min(2, Math.max(0, Math.round(g['bicim'] ?? VARSAYILAN.bicim)));
  const k = [3, 5, 7].includes(Math.round(g['k'] ?? VARSAYILAN.k)) ? Math.round(g['k'] ?? VARSAYILAN.k) : VARSAYILAN.k;
  const e = yapiElemani(BICIMLER[bicim]!, k);
  const asindiran = islem === 0 || islem === 2;
  const ilk = asindiran ? asindir(IKILI, e, k) : genislet(IKILI, e, k);
  const son = uygula(islem, IKILI, e, k);
  const karsi = uygula(KARSI[islem], IKILI, e, k);
  // Büyüteçteki 7 × 7 bölgede elemanın altına düşen pikseller ve ortadaki pikselin ilk aşamadaki yeni değeri.
  const yer = asindiran ? LEKE : DELIK;
  const pencere = bolge(IKILI, yer.satir, yer.sutun, 7);
  const r = Math.floor(k / 2);
  const altinda = pencere.map((x, i) => {
    const [a, b] = [Math.floor(i / 7) - 3 + r, (i % 7) - 3 + r];
    return a >= 0 && a < k && b >= 0 && b < k && e[a * k + b] ? x : null;
  });
  const secilen = altinda.filter((x): x is number => x !== null);
  const merkez = asindiran ? Math.min(...secilen) : Math.max(...secilen);
  const degisen = IKILI.v.map((x, i) => (x !== son.v[i] ? 1 : 0));
  return {
    islem,
    bicim,
    k,
    e,
    asindiran,
    yer,
    altinda,
    merkez,
    ilk,
    son,
    karsi,
    degisen,
    once: say(IKILI),
    sayIlk: say(ilk),
    saySon: say(son),
    sayKarsi: say(karsi),
    silinen: IKILI.v.filter((x, i) => x > 0 && son.v[i] === 0).length,
    eklenen: IKILI.v.filter((x, i) => x === 0 && son.v[i]! > 0).length,
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const deger = {
    k: h.k,
    beyaz0: h.once.beyaz,
    leke0: h.once.leke,
    delik0: h.once.delik,
    beyaz1: h.sayIlk.beyaz,
    leke1: h.sayIlk.leke,
    delik1: h.sayIlk.delik,
    beyaz2: h.saySon.beyaz,
    leke2: h.saySon.leke,
    delik2: h.saySon.delik,
    beyazK: h.sayKarsi.beyaz,
    lekeK: h.sayKarsi.leke,
    delikK: h.sayKarsi.delik,
    satir: h.yer.satir,
    sutun: h.yer.sutun,
    merkez: h.merkez,
    silinen: h.silinen,
    eklenen: h.eklenen,
  };
  const hesap = { elemanPiksel: h.e.reduce((a, b) => a + b, 0) };
  const izgaraX = BUYUTEC.x + (7 * BUYUTEC.h) / 2;
  const r = Math.floor(h.k / 2);
  const kutuYer = BUYUTEC.x + (3 - r) * BUYUTEC.h;
  const sayi = h.altinda.map((x) => (x === null ? '' : x));
  const buyutecYok = { 'izgara-buyutec': null, buyutec: null, 'kutu-eleman': null, 'yazi-buyutec': null, 'yazi-kural': null };
  const sag = (src: string, baslik: string, sayim: string) => ({
    ...resim('sag', YER.sag, src),
    ...yazi('sag', ORTA.sag, baslik),
    ...yazi('sagAlt', ORTA.sag, sayim, 300),
  });
  const ad = ISLEMLER[h.islem];
  const ilkAd = h.asindiran ? 'asindirma' : 'genisletme';

  const steps: Step[] = [
    {
      id: 'levha',
      duration: 800,
      patch: { ...resim('sol', YER.sol, griAdres(IKILI)), ...yazi('sol', ORTA.sol, 'levha'), ...yazi('solAlt', ORTA.sol, 'sayim0', 300) },
    },
    {
      id: 'eleman',
      duration: 1000,
      patch: {
        ...buyutec(IKILI, h.yer.satir, h.yer.sutun, { sayi }),
        'kutu-eleman': { x: kutuYer, y: BUYUTEC.y + (3 - r) * BUYUTEC.h, w: h.k * BUYUTEC.h, h: h.k * BUYUTEC.h },
        ...yazi('buyutec', izgaraX, `eleman${h.bicim}`, 60),
      },
    },
    {
      id: h.asindiran ? 'kural-min' : 'kural-max',
      duration: 1000,
      patch: { ...buyutec(IKILI, h.yer.satir, h.yer.sutun, { sayi, vurgu: 24 }), ...yazi('kural', izgaraX, h.asindiran ? 'enKucuk' : 'enBuyuk', 280) },
    },
    { id: ilkAd, duration: 1000, patch: { ...buyutecYok, ...sag(griAdres(h.ilk), ilkAd, 'sayim1') } },
  ];
  if (h.islem >= 2) steps.push({ id: ad, duration: 1000, patch: sag(griAdres(h.son), ad, 'sayim2') });
  steps.push(
    { id: 'fark', duration: 900, patch: sag(maskeAdres(h.son, h.degisen), 'fark', 'farkSayim') },
    { id: `karsi-${ad}`, duration: 1000, patch: sag(griAdres(h.karsi), ISLEMLER[KARSI[h.islem]], 'sayimK') },
    { id: 'ozet', duration: 500 },
  );
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'morfoloji',
  sira: 13,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/esikleme'],
  ilgili: ['goruntu-isleme/segmentasyon', 'goruntu-isleme/evrisim'],
  girdiler: [
    { id: 'islem', min: 0, max: 3, adim: 1, varsayilan: VARSAYILAN.islem },
    { id: 'bicim', min: 0, max: 2, adim: 1, varsayilan: VARSAYILAN.bicim },
    { id: 'k', min: 3, max: 7, adim: 2, varsayilan: VARSAYILAN.k },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.saySon.beyaz, h.saySon.leke, h.saySon.delik, h.sayKarsi.beyaz, h.sayKarsi.leke, h.sayKarsi.delik, h.merkez, ...h.e];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'x = np.array(IKILI, np.uint8)',
        'x = x.reshape(64, 64)',
        'k, r = {k:t}, {k:t} // 2',
        'i, j = np.mgrid[-r:r + 1, -r:r + 1]',
        'd = r * np.sqrt(1 - (i / r) ** 2)',
        'e = [np.ones((k, k), bool),',
        '     (i == 0) | (j == 0),',
        '     abs(j) <= np.round(d)][{bicim:t}]',
        '',
        'def morf(x, f, v):',
        '    p = np.pad(x, r,',
        '        constant_values=v)',
        '    y = np.full_like(x, v)',
        '    for a, b in zip(*np.nonzero(e)):',
        '        y = f(y, p[a:a+64, b:b+64])',
        '    return y',
        '',
        'def asindir(x):',
        '    return morf(x, np.minimum, 255)',
        '',
        'def genislet(x):',
        '    return morf(x, np.maximum, 0)',
        '',
        'y = [asindir(x), genislet(x),',
        '     genislet(asindir(x)),',
        '     asindir(genislet(x))][{islem:t}]',
        'print((x > 0).sum(), (y > 0).sum())',
      ],
      isaret: {
        levha: [3, 4],
        eleman: [5, 6, 7, 8, 9, 10],
        'kural-min': [16, 17, 21],
        'kural-max': [16, 17, 24],
        asindirma: [20, 21],
        genisletme: [23, 24],
        acma: [27],
        kapama: [28],
        fark: [29],
        'karsi-asindirma': [26],
        'karsi-genisletme': [26],
        'karsi-acma': [28],
        'karsi-kapama': [27],
        ozet: [26, 27, 28],
      },
    },
    kutuphane: {
      kutuphane: 'OpenCV',
      satirlar: [
        'import cv2',
        'import numpy as np',
        '',
        'x = np.array(IKILI, np.uint8)',
        'x = x.reshape(64, 64)',
        'B = (cv2.MORPH_RECT, cv2.MORPH_CROSS,',
        '     cv2.MORPH_ELLIPSE)',
        'e = cv2.getStructuringElement(',
        '    B[{bicim:t}], ({k:t}, {k:t}))',
        'I = (cv2.MORPH_ERODE,',
        '     cv2.MORPH_DILATE,',
        '     cv2.MORPH_OPEN, cv2.MORPH_CLOSE)',
        'y = cv2.morphologyEx(x, I[{islem:t}], e)',
        '',
        'n, _ = cv2.connectedComponents(y)',
        'print((y > 0).sum(), max(0, n - 2))',
        'm, lab = cv2.connectedComponents(',
        '    255 - y, connectivity=4)',
        'kn = np.unique(np.r_[lab[0], lab[-1],',
        '    lab[:, 0], lab[:, -1]])',
        'print(m - 1 - (kn > 0).sum())',
      ],
      isaret: {
        levha: [4, 5],
        eleman: [6, 7, 8, 9],
        'kural-min': [8, 9],
        'kural-max': [8, 9],
        asindirma: [10, 13],
        genisletme: [11, 13],
        acma: [12, 13],
        kapama: [12, 13],
        fark: [13, 16],
        'karsi-asindirma': [11, 13, 16],
        'karsi-genisletme': [10, 13, 16],
        'karsi-acma': [12, 13, 21],
        'karsi-kapama': [12, 13, 16],
        ozet: [13, 16, 21],
      },
    },
  },
});
