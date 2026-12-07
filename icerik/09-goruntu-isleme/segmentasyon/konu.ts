import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { bolge, bolgeBuyut, GRI, N } from '@/lib/goruntu.ts';
import { BUYUTEC, buyutec, griAdres, maskeAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Bölge büyütme, 2. ünitedeki BFS'nin görüntü üstündeki halidir. Tohum piksel kuyruğa girer; kuyruktan çıkan her
// pikselin dört komşusundan değeri tohumunkinden en çok tolerans kadar farklı olanlar bölgeye ve kuyruğa girer.
// Kuyruk boşalınca bölge biter. Sahne bölgeyi, büyümenin ilk dörtte birini ve daha geniş bir toleransın sonucunu
// gösterir.
const VARSAYILAN = { satir: 32, sutun: 8, tol: 20 } as const;
const GRI_ADRES = griAdres(GRI);

// Bölgenin dışında kalıp bölgeye dört komşulukla değen pikseller: büyümenin durduğu sınır.
function sinir(b: readonly number[]): number {
  let say = 0;
  for (let i = 0; i < N * N; i++) {
    if (b[i]) continue;
    const [a, c] = [Math.floor(i / N), i % N];
    if ((a > 0 && b[i - N]) || (a < N - 1 && b[i + N]) || (c > 0 && b[i - 1]) || (c < N - 1 && b[i + 1])) say++;
  }
  return say;
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const satir = Math.min(N - 1, Math.max(0, Math.round(g['satir'] ?? VARSAYILAN.satir)));
  const sutun = Math.min(N - 1, Math.max(0, Math.round(g['sutun'] ?? VARSAYILAN.sutun)));
  const tol = Math.min(255, Math.max(0, Math.round(g['tol'] ?? VARSAYILAN.tol)));
  // Karşılaştırma için iki katı tolerans; 0'da en az 5.
  const tol2 = Math.min(255, Math.max(5, 2 * tol));
  const tohum = GRI.v[satir * N + sutun]!;
  const { bolge: b, sira } = bolgeBuyut(GRI, satir, sutun, tol);
  const genis = bolgeBuyut(GRI, satir, sutun, tol2).bolge;
  const kDalga = Math.ceil(sira.length / 4);
  // Büyüteçteki 7 × 7 bölgenin her pikselinin kuyruğa giriş sırası, 1'den başlayarak; bölge dışındaysa boş.
  const sirasi = new Map(sira.map((p, i) => [p, i + 1]));
  const pencere = bolge(GRI, satir, sutun, 7).map((_, i) => {
    const [a, c] = [satir + Math.floor(i / 7) - 3, sutun + (i % 7) - 3];
    return a >= 0 && a < N && c >= 0 && c < N ? (sirasi.get(a * N + c) ?? '') : '';
  });
  return {
    satir,
    sutun,
    tol,
    tol2,
    tohum,
    bolge: b,
    sira,
    genis,
    kDalga,
    pencere,
    boyut: sira.length,
    boyut2: genis.reduce((t, x) => t + x, 0),
    sinir: sinir(b),
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const deger = {
    satir: h.satir,
    sutun: h.sutun,
    tol: h.tol,
    tol2: h.tol2,
    tohum: h.tohum,
    alt: Math.max(0, h.tohum - h.tol),
    ust: Math.min(255, h.tohum + h.tol),
    boyut: h.boyut,
    boyut2: h.boyut2,
    kDalga: h.kDalga,
    sinir: h.sinir,
  };
  const hesap = { yuzde: Math.round((100 * h.boyut) / (N * N)), komsuSayisi: h.pencere.filter((x) => x !== '').length };
  const izgaraX = BUYUTEC.x + (7 * BUYUTEC.h) / 2;
  const dalga = new Array<number>(N * N).fill(0);
  for (const p of h.sira.slice(0, h.kDalga)) dalga[p] = 1;
  const buyutecYok = { 'izgara-buyutec': null, buyutec: null, 'yazi-buyutec': null };

  const steps: Step[] = [
    { id: 'goruntu', duration: 800, patch: { ...resim('gri', YER.sol, GRI_ADRES), ...yazi('gri', ORTA.sol, 'gri') } },
    {
      id: 'tohum',
      duration: 1000,
      patch: {
        ...buyutec(GRI, h.satir, h.sutun, { vurgu: 24 }),
        ...yazi('buyutec', izgaraX, 'tohum', 60),
        ...yazi('aralik', ORTA.sol, 'aralik', 300),
      },
    },
    { id: 'kuyruk', duration: 1100, patch: { ...buyutec(GRI, h.satir, h.sutun, { vurgu: 24, sayi: h.pencere }), ...yazi('buyutec', izgaraX, 'sira', 60) } },
    {
      id: 'dalga',
      duration: 1000,
      patch: { ...buyutecYok, ...resim('bolge', YER.sag, maskeAdres(GRI, dalga)), ...yazi('bolge', ORTA.sag, 'dalga') },
    },
    {
      id: 'bolge',
      duration: 1000,
      patch: { ...resim('bolge', YER.sag, maskeAdres(GRI, h.bolge)), ...yazi('bolge', ORTA.sag, 'bolge'), ...yazi('sinir', ORTA.sag, 'sinir', 300) },
    },
    {
      id: 'tolerans',
      duration: 1000,
      patch: {
        ...resim('gri', YER.sol, maskeAdres(GRI, h.genis, 'pirinc')),
        ...yazi('gri', ORTA.sol, 'genis'),
        ...yazi('aralik', ORTA.sol, 'genisBoyut', 300),
        ...yazi('sinir', ORTA.sag, 'boyut', 300),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'segmentasyon',
  sira: 14,
  sahne: { tur: 'piksel' },
  onKosul: ['arama/bfs', 'goruntu-isleme/esikleme'],
  ilgili: ['goruntu-isleme/morfoloji', 'goruntu-isleme/histogram'],
  girdiler: [
    { id: 'satir', min: 0, max: N - 1, adim: 1, varsayilan: VARSAYILAN.satir },
    { id: 'sutun', min: 0, max: N - 1, adim: 1, varsayilan: VARSAYILAN.sutun },
    { id: 'tol', min: 0, max: 60, adim: 1, varsayilan: VARSAYILAN.tol },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.tohum, h.boyut, h.sinir, h.boyut2, ...h.sira.slice(0, 12)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        'from collections import deque',
        '',
        'g = np.array(GRI, np.int16)',
        'g = g.reshape(64, 64)',
        's, c, tol = {satir:t}, {sutun:t}, {tol:t}',
        't0 = g[s, c]',
        'bolge = np.zeros((64, 64), bool)',
        'bolge[s, c] = True',
        'kuyruk = deque([(s, c)])',
        'while kuyruk:',
        '    a, b = kuyruk.popleft()',
        '    for da, db in ((-1, 0), (1, 0),',
        '                   (0, -1), (0, 1)):',
        '        y, x = a + da, b + db',
        '        if not (0 <= y < 64',
        '                and 0 <= x < 64):',
        '            continue',
        '        if bolge[y, x]:',
        '            continue',
        '        if abs(g[y, x] - t0) > tol:',
        '            continue',
        '        bolge[y, x] = True',
        '        kuyruk.append((y, x))',
        'print(bolge.sum())',
      ],
      isaret: {
        goruntu: [4, 5],
        tohum: [6, 7, 21],
        kuyruk: [10, 11, 12, 13, 14],
        dalga: [12, 23, 24],
        bolge: [23, 25],
        tolerans: [6, 21],
        ozet: [11, 21, 24],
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
        's, c, tol = {satir:t}, {sutun:t}, {tol:t}',
        'm = np.zeros((66, 66), np.uint8)',
        'bay = (4 | cv2.FLOODFILL_FIXED_RANGE',
        '    | cv2.FLOODFILL_MASK_ONLY',
        '    | 1 << 8)',
        'cv2.floodFill(g, m, (c, s), 0,',
        '    tol, tol, bay)',
        'bolge = m[1:-1, 1:-1] == 1',
        'print(bolge.sum())',
      ],
      isaret: {
        goruntu: [4, 5],
        tohum: [6, 11],
        kuyruk: [8, 11, 12],
        dalga: [11, 12],
        bolge: [13, 14],
        tolerans: [6, 12],
        ozet: [8, 11, 12],
      },
    },
  },
});
