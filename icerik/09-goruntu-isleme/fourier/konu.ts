import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { bayta, fft2, frekansSuz, genlik, GRI, kaydir, maske, N, type Resim } from '@/lib/goruntu.ts';
import { griAdres, isiAdres, ORTA, resim, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Fourier dönüşümü görüntüyü dalgaların toplamı olarak yazar. Önce tek yönlü iki dalga ve spektrumlarındaki
// nokta çiftleri, sonra görüntünün logaritmik genlik spektrumu, en sonda bir maskeyle süzüp ters dönüşüm.
// Hesap np.fft ile aynıdır: fft2, fftshift, ifft2.
const VARSAYILAN = { filtre: 0, yaricap: 8 } as const;
const GENLIK = 100;
// x yönündeki dalga 4, y yönündeki dalga 8 periyot.
const KX = 4;
const KY = 8;
const OLCEK = 224 / N;

const dalga = (fx: number, fy: number): Resim => ({
  n: N,
  m: N,
  v: Array.from({ length: N * N }, (_, i) => GENLIK * Math.cos((2 * Math.PI * (fx * (i % N) + fy * Math.floor(i / N))) / N)),
});
const DALGA_X = dalga(KX, 0);
const DALGA_Y = dalga(0, KY);
const TOPLAM: Resim = { n: N, m: N, v: DALGA_X.v.map((x, i) => x + DALGA_Y.v[i]!) };

// Ortalanmış genlik spektrumu; görüntü için logaritmik, log(1 + |F|), yoksa büyük merkez her şeyi bastırır.
const ortaGenlik = (r: Resim) => kaydir(genlik(fft2(r)), N);
const F = fft2(GRI);
const LOG_SPEKTRUM = kaydir(genlik(F), N).map((x) => Math.log1p(x));

// Ortalanmış spektrumda bir frekansın çevresine kutu: nokta tek piksel, 3,5 sahne pikseli olduğu için.
const kutu = (ad: string, satir: number, sutun: number): StatePatch => ({
  [`kutu-${ad}`]: { x: YER.sag.x + (sutun + 0.5) * OLCEK - 8, y: YER.sag.y + (satir + 0.5) * OLCEK - 8, w: 16, h: 16 },
});
const M = N / 2;

export function hesapla(g: Readonly<Record<string, number>>) {
  const yuksek = Math.round(g['filtre'] ?? VARSAYILAN.filtre) === 1;
  const yaricap = Math.max(0, g['yaricap'] ?? VARSAYILAN.yaricap);
  const ms = maske(N, yaricap, !yuksek);
  const suzulmus = frekansSuz(GRI, yaricap, !yuksek);
  // Parseval: enerji, genliklerin karelerinin toplamıdır. Sıfır frekans, yani ortalama, enerjinin neredeyse
  // tamamını taşır; pay bu yüzden ortalama dışındaki enerjiye göre, yüzde olarak verilir.
  const ms0 = kaydir(ms, N);
  let [tutulan, toplamEnerji] = [0, 0];
  for (let i = 1; i < N * N; i++) {
    const e = F.re[i]! * F.re[i]! + F.im[i]! * F.im[i]!;
    toplamEnerji += e;
    if (ms0[i]) tutulan += e;
  }
  return {
    yuksek,
    yaricap,
    ms,
    suzulmus,
    frekans: ms.reduce((a, b) => a + b, 0),
    enerji: (100 * tutulan) / toplamEnerji,
    dc: F.re[0]!,
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const tur = h.yuksek ? 'yuksek' : 'alcak';
  const deger = {
    yaricap: h.yaricap,
    frekans: h.frekans,
    enerji: h.enerji,
    toplam: h.dc,
    ortalama: h.dc / (N * N),
    kx: KX,
    ky: KY,
    tepe: (GENLIK * N * N) / 2,
  };
  const hesap = { boyut: N * N };
  const sol = (src: string, etiket: string) => ({ ...resim('sol', YER.sol, src), ...yazi('sol', ORTA.sol, etiket) });
  const sag = (src: string, etiket: string) => ({ ...resim('sag', YER.sag, src), ...yazi('sag', ORTA.sag, etiket) });
  const isi = (v: readonly number[]) => isiAdres({ n: N, m: N, v });
  const kutuYok = { 'kutu-a': null, 'kutu-b': null, 'kutu-c': null, 'kutu-d': null } as const;
  const sonuc = h.yuksek ? isiAdres(h.suzulmus) : griAdres(bayta(h.suzulmus));
  const steps: Step[] = [
    {
      id: 'dalga-x',
      duration: 1000,
      patch: { ...sol(isiAdres(DALGA_X), 'dalgaX'), ...sag(isi(ortaGenlik(DALGA_X)), 'genlik'), ...kutu('a', M, M - KX), ...kutu('b', M, M + KX) },
    },
    {
      id: 'dalga-y',
      duration: 1000,
      patch: { ...sol(isiAdres(DALGA_Y), 'dalgaY'), ...sag(isi(ortaGenlik(DALGA_Y)), 'genlik'), ...kutu('a', M - KY, M), ...kutu('b', M + KY, M) },
    },
    {
      id: 'toplam',
      duration: 1000,
      patch: {
        ...sol(isiAdres(TOPLAM), 'toplam'),
        ...sag(isi(ortaGenlik(TOPLAM)), 'genlik'),
        ...kutu('a', M, M - KX),
        ...kutu('b', M, M + KX),
        ...kutu('c', M - KY, M),
        ...kutu('d', M + KY, M),
      },
    },
    { id: 'goruntu', duration: 1000, patch: { ...kutuYok, ...sol(griAdres(GRI), 'gri'), ...sag(isi(LOG_SPEKTRUM), 'logGenlik') } },
    { id: 'merkez', duration: 900, patch: { ...kutu('a', M, M), ...yazi('dc', ORTA.sag, 'dc', 304) } },
    {
      id: `maske-${tur}`,
      duration: 1000,
      patch: { 'kutu-a': null, ...sag(isi(LOG_SPEKTRUM.map((x, i) => x * h.ms[i]!)), `maske-${tur}`), ...yazi('dc', ORTA.sag, 'enerjiYazi', 304) },
    },
    { id: `ters-${tur}`, duration: 1000, patch: sol(sonuc, `sonuc-${tur}`) },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

// Defterde karşılaştırılan pikseller: kenarda, dondurmada, gökyüzünde.
const PIKSELLER = [27 * N + 20, 32 * N + 32, 0, 50 * N + 10] as const;

export default konuTanimla({
  unite: 'goruntu-isleme',
  slug: 'fourier',
  sira: 11,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/yumusatma', 'goruntu-isleme/kenar-bulma', 'matematik/matris-carpimi'],
  ilgili: ['goruntu-isleme/evrisim', 'goruntu-isleme/ornekleme'],
  girdiler: [
    { id: 'filtre', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.filtre },
    { id: 'yaricap', min: 1, max: 32, adim: 1, varsayilan: VARSAYILAN.yaricap },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.dc, h.frekans, h.enerji, ...PIKSELLER.map((i) => h.suzulmus.v[i]!), h.suzulmus.v.reduce((a, b) => a + b * b, 0)];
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
        'n = np.arange(64)',
        'dx = 100 * np.cos(2 * np.pi * 4',
        '                  * n / 64)',
        'dalga = np.tile(dx, (64, 1))',
        '',
        'W = np.exp(-2j * np.pi',
        '           * np.outer(n, n) / 64)',
        'F = W @ g @ W',
        'S = np.roll(F, (32, 32), (0, 1))',
        'spektrum = np.log1p(np.abs(S))',
        'print(F[0, 0].real, g.sum())',
        '',
        'r, c = np.meshgrid(n - 32, n - 32,',
        '                   indexing="ij")',
        'maske = np.hypot(r, c) <= {yaricap:t}',
        'tur = {filtre:t}',
        'if tur == 1:',
        '    maske = ~maske',
        'G = F * np.roll(maske, (32, 32),',
        '                (0, 1))',
        'Wt = np.conj(W) / 64',
        's = (Wt @ G @ Wt).real',
      ],
      isaret: {
        'dalga-x': [5, 6, 7, 8],
        'dalga-y': [8],
        toplam: [6, 7, 8],
        goruntu: [10, 11, 12, 13, 14],
        merkez: [15],
        'maske-alcak': [17, 18, 19],
        'maske-yuksek': [17, 18, 19, 20, 21, 22],
        'ters-alcak': [23, 24, 25, 26],
        'ters-yuksek': [23, 24, 25, 26],
        ozet: [12, 19, 26],
      },
    },
    kutuphane: {
      kutuphane: 'np.fft',
      satirlar: [
        'import numpy as np',
        '',
        'g = np.array(GRI, float)',
        'g = g.reshape(64, 64)',
        '',
        'F = np.fft.fft2(g)',
        'S = np.fft.fftshift(F)',
        'spektrum = np.log1p(np.abs(S))',
        'print(F[0, 0].real, g.sum())',
        '',
        'n = np.arange(64) - 32',
        'r, c = np.meshgrid(n, n,',
        '                   indexing="ij")',
        'maske = np.hypot(r, c) <= {yaricap:t}',
        'tur = {filtre:t}',
        'if tur == 1:',
        '    maske = ~maske',
        'G = F * np.fft.ifftshift(maske)',
        's = np.fft.ifft2(G).real',
      ],
      isaret: {
        'dalga-x': [6, 7],
        'dalga-y': [6, 7],
        toplam: [6, 7],
        goruntu: [6, 7, 8],
        merkez: [9],
        'maske-alcak': [11, 12, 13, 14],
        'maske-yuksek': [11, 12, 13, 14, 15, 16, 17],
        'ters-alcak': [18, 19],
        'ters-yuksek': [18, 19],
        ozet: [6, 14, 19],
      },
    },
  },
});
