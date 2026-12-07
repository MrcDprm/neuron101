import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { deger, evrisim, kanal, tensor, type Katman } from '@/lib/evrisimli.ts';
import { haritaAdres, haritaYigini, resimYamasi, yiginSil } from '@/lib/evrisimli-sahnesi.ts';
import { RENKLI } from '@/lib/goruntu.ts';
import { BOY, griAdres, ORTA, renkAdres, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Kanallar: renkli bir görüntü üç kanallı bir girdidir. Bir evrişim filtresinin her girdi kanalı için ayrı bir 3 × 3
// ağırlık tablosu vardır; filtre her kanalı kendi tablosuyla çarpar, üç toplam ve bias toplanır ve çıktıda tek bir
// harita olur. 1 × 1 evrişim komşuluğa bakmaz, her pikselde kanalları karıştırır. Girdi 9. ünitenin 64 × 64
// dondurma görüntüsü, 4 × 4 blokların ortalamasıyla 16 × 16'ya küçültülmüş hali.
const VARSAYILAN = { kanal: 0, konum: 1 } as const;
const N = 16;
const HARITA = 14;
const BLOK = 64 / N;

// Küçük görüntü: kırmızı, yeşil, mavi sırasıyla piksel piksel, 0-255 arası ondalıklı değerler.
const RGB16: readonly number[] = Array.from({ length: N * N * 3 }, (_, i) => {
  const [p, k] = [Math.floor(i / 3), i % 3];
  const [r, c] = [Math.floor(p / N), p % N];
  let t = 0;
  for (let a = 0; a < BLOK; a++) for (let b = 0; b < BLOK; b++) t += RENKLI[3 * ((r * BLOK + a) * 64 + c * BLOK + b) + k]!;
  return t / (BLOK * BLOK);
});
// Ağın girdisi kanal önce: 3 × 16 × 16, değerler 0-1 arası.
const X = tensor(3, N, N, Array.from({ length: 3 * N * N }, (_, i) => RGB16[3 * (i % (N * N)) + Math.floor(i / (N * N))]! / 255));

// Elle seçilmiş dört filtre; eğitilmedi. Her biri 3 kanal × 3 × 3 ağırlık, PyTorch sırasıyla.
const BIR = Array<number>(9).fill(1);
const SIFIR = Array<number>(9).fill(0);
const EKSI = Array<number>(9).fill(-1);
const KENAR = [1, 1, 1, 0, 0, 0, -1, -1, -1];
export const FILTRELER: Katman = {
  w: [
    // 0: kırmızı eksi yeşil; pembe ve turuncu yerlerde artı.
    ...BIR,
    ...EKSI,
    ...SIFIR,
    // 1: yeşil eksi kırmızı ve mavi; fıstıklı topta artı.
    ...EKSI,
    ...BIR.map((x) => 2 * x),
    ...EKSI,
    // 2: mavi eksi kırmızı; gökyüzünde artı.
    ...EKSI,
    ...SIFIR,
    ...BIR,
    // 3: her kanalda aynı yatay kenar; üstü açık, altı koyu yerde artı.
    ...KENAR,
    ...KENAR,
    ...KENAR,
  ],
  b: [-0.5, -0.5, -0.5, 0],
  cikis: 4,
  k: 3,
};
// 1 × 1 evrişim: OpenCV'nin gri formülünün katsayıları, bias 0.
export const GRI: Katman = { w: [0.299, 0.587, 0.114], b: [0], cikis: 1, k: 1 };
// Hazır konumlar, haritadaki satır ve sütun: gökyüzü, pembe top, fıstıklı top, külah.
export const KONUMLAR = [
  [2, 1],
  [1, 6],
  [6, 6],
  [10, 6],
] as const;
const FILTRE_ADI = ['filtre-kirmizi', 'filtre-yesil', 'filtre-mavi', 'filtre-kenar'] as const;

const H = evrisim(X, FILTRELER);
const G = evrisim(X, GRI);
const ENBUYUK_H = Math.max(...H.v.map(Math.abs));

export function hesapla(g: Readonly<Record<string, number>>) {
  const o = Math.min(3, Math.max(0, Math.round(g['kanal'] ?? VARSAYILAN.kanal)));
  const konum = Math.min(3, Math.max(0, Math.round(g['konum'] ?? VARSAYILAN.konum)));
  const [r, c] = KONUMLAR[konum]!;
  const w = FILTRELER.w.slice(o * 27, o * 27 + 27);
  // Kanal başına toplam: penceredeki dokuz piksel, o kanalın tablosuyla çarpılıp toplanır.
  const toplamlar = [0, 1, 2].map((k) => {
    let t = 0;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) t += w[k * 9 + a * 3 + b]! * deger(X, k, r + a, c + b);
    return t;
  });
  const harita = kanal(H, o);
  return {
    o,
    konum,
    r,
    c,
    w,
    toplamlar,
    bias: FILTRELER.b[o]!,
    z: deger(H, o, r, c),
    harita,
    enBuyuk: Math.max(...harita),
    enKucuk: Math.min(...harita),
    gri: deger(G, 0, r + 1, c + 1),
    parametre: FILTRELER.w.length + FILTRELER.b.length,
    griParametre: GRI.w.length + GRI.b.length,
  };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const degerler = { kanal: h.o, konum: h.konum, satir: h.r, sutun: h.c, bias: h.bias, parametre: h.parametre, griParametre: h.griParametre };
  const hesap = { s0: h.toplamlar[0]!, s1: h.toplamlar[1]!, s2: h.toplamlar[2]!, z: h.z, enBuyuk: h.enBuyuk, enKucuk: h.enKucuk, gri: h.gri };

  // Sağda üç sütun, her kanal için bir: üstte kanalın görüntüsü, altında filtrenin o kanaldaki tablosu.
  const KANAL = 72;
  const kx = (k: number) => YER.sag.x + k * (KANAL + 4);
  const olcek = BOY / N;
  const kucuk = KANAL / N;
  const enBuyukW = Math.max(...h.w.map(Math.abs));
  const adlar = ['kanalR', 'kanalG', 'kanalB'];
  const kanalGoruntusu = (k: number) => griAdres({ n: N, m: N, v: Array.from({ length: N * N }, (_, i) => RGB16[3 * i + k]!) });
  const kanallar = Object.assign(
    {},
    ...[0, 1, 2].map((k) => ({
      ...resimYamasi(`kanal${k}`, kx(k), 64, KANAL, kanalGoruntusu(k)),
      ...yazi(`kanal${k}`, kx(k) + KANAL / 2, adlar[k]!),
      [`kutu-k${k}`]: { x: kx(k) + h.c * kucuk, y: 64 + h.r * kucuk, w: 3 * kucuk, h: 3 * kucuk },
    })),
  );
  const filtreler = Object.fromEntries(
    [0, 1, 2].map((k) => [`izgara-f${k}`, { x: kx(k), y: 156, h: 24, n: 3, m: 3, mod: 'isi', v: h.w.slice(k * 9, k * 9 + 9).map((x) => x / enBuyukW).join(',') }]),
  );
  const toplamlar = Object.assign({}, ...[0, 1, 2].map((k) => yazi(`s${k}`, kx(k) + KANAL / 2, `toplam${k}`, 252)));
  const sagSil = Object.fromEntries(
    [0, 1, 2].flatMap((k) => [`resim-kanal${k}`, `yazi-kanal${k}`, `kutu-k${k}`, `izgara-f${k}`, `yazi-s${k}`]).map((id) => [id, null]),
  );
  const kanalHaritalari = [0, 1, 2, 3].map((k) => kanal(H, k));
  const YIGIN = { x: 320, y: 56, boy: 100, aralik: 8, sutun: 2 } as const;
  const sol = (src: string) => resimYamasi('sol', YER.sol.x, YER.sol.y, BOY, src);
  const sag = (src: string) => resimYamasi('sag', YER.sag.x, YER.sag.y, BOY, src);

  const steps: Step[] = [
    {
      id: 'renkli',
      duration: 800,
      patch: {
        ...sol(renkAdres(RGB16, N)),
        ...yazi('sol', ORTA.sol, 'renkli'),
        'kutu-pencere': { x: YER.sol.x + h.c * olcek, y: YER.sol.y + h.r * olcek, w: 3 * olcek, h: 3 * olcek },
      },
    },
    { id: 'kanallar', duration: 1000, patch: kanallar },
    { id: FILTRE_ADI[h.o]!, duration: 1200, patch: filtreler },
    { id: 'carpim', duration: 1000, patch: toplamlar },
    { id: 'toplam', duration: 1000, patch: yazi('alt', ORTA.sag, 'z', 304) },
    {
      id: 'harita',
      duration: 1100,
      patch: {
        ...sagSil,
        'yazi-alt': null,
        ...sag(haritaAdres(kanal(H, h.o), HARITA, HARITA, ENBUYUK_H)),
        ...yazi('sag', ORTA.sag, 'harita'),
        // 14 × 14 harita 224 piksele çizildiği için bir piksel 16 piksel.
        'kutu-piksel': { x: YER.sag.x + h.c * 16, y: YER.sag.y + h.r * 16, w: 16, h: 16 },
      },
    },
    {
      id: 'cikis-kanallari',
      duration: 1100,
      patch: {
        'resim-sag': null,
        'kutu-piksel': null,
        ...haritaYigini('cikis', kanalHaritalari, HARITA, YIGIN),
        'kutu-secili': {
          x: YIGIN.x + (h.o % 2) * (YIGIN.boy + YIGIN.aralik) - 3,
          y: YIGIN.y + Math.floor(h.o / 2) * (YIGIN.boy + YIGIN.aralik) - 3,
          w: YIGIN.boy + 6,
          h: YIGIN.boy + 6,
        },
        ...yazi('sag', ORTA.sag, 'cikisKanallari'),
      },
    },
    {
      id: 'bir-bir',
      duration: 1100,
      patch: {
        ...yiginSil('cikis', 4),
        'kutu-secili': null,
        ...sag(griAdres({ n: N, m: N, v: G.v.map((x) => 255 * x) })),
        ...yazi('sag', ORTA.sag, 'birBir'),
        ...yazi('alt', ORTA.sag, 'griFormul', 304),
        // Seçili pencerenin ortasındaki piksel, iki görüntüde de.
        'kutu-pencere': { x: YER.sol.x + (h.c + 1) * olcek, y: YER.sol.y + (h.r + 1) * olcek, w: olcek, h: olcek },
        'kutu-gri': { x: YER.sag.x + (h.c + 1) * olcek, y: YER.sag.y + (h.r + 1) * olcek, w: olcek, h: olcek },
      },
    },
    {
      id: 'parametre',
      duration: 1000,
      patch: { 'yazi-alt': null, ...yazi('parametre', 280, 'parametre', 304), ...yazi('griParametre', 280, 'griParametre', 328) },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger: degerler, hesap }, steps } };
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'kanallar',
  sira: 4,
  sahne: { tur: 'piksel' },
  onKosul: ['evrisimli-aglar/evrisim-katmani', 'goruntu-isleme/renk-uzaylari'],
  ilgili: ['evrisimli-aglar/vgg-inception', 'evrisimli-aglar/katmanlar-ne-gorur', 'goruntu-isleme/dijital-goruntu'],
  girdiler: [
    { id: 'kanal', min: 0, max: 3, adim: 1, varsayilan: VARSAYILAN.kanal },
    { id: 'konum', min: 0, max: 3, adim: 1, varsayilan: VARSAYILAN.konum },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.z, ...h.toplamlar, h.enBuyuk, h.enKucuk, h.gri, h.parametre, h.griParametre];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'img = np.array(RENKLI, float)',
        'img = img.reshape(16, 4, 16, 4, 3)',
        'x = img.mean(axis=(1, 3)) / 255',
        'x = np.moveaxis(x, 2, 0)',
        'W = np.array(FILTRE)',
        'W = W.reshape(4, 3, 3, 3)',
        'b = np.array(BIAS)',
        'o = {kanal:t}',
        'r, c = KONUM[{konum:t}]',
        'p = x[:, r:r + 3, c:c + 3]',
        's = (p * W[o]).sum(axis=(1, 2))',
        'print(s, s.sum() + b[o])',
        'h = np.zeros((4, 14, 14))',
        'for i in range(14):',
        '    for j in range(14):',
        '        q = x[:, i:i + 3, j:j + 3]',
        '        t = (q * W).sum((1, 2, 3))',
        '        h[:, i, j] = t + b',
        'print(h[o].max(), h[o].min())',
        'g = np.array([0.299, 0.587, 0.114])',
        'gri = np.tensordot(g, x, axes=1)',
        'print(gri[r + 1, c + 1])',
        'print(W.size + b.size, g.size + 1)',
      ],
      isaret: {
        renkli: [3, 4, 5],
        kanallar: [6],
        'filtre-kirmizi': [7, 8, 10],
        'filtre-yesil': [7, 8, 10],
        'filtre-mavi': [7, 8, 10],
        'filtre-kenar': [7, 8, 10],
        carpim: [11, 12, 13],
        toplam: [9, 14],
        harita: [15, 16, 17, 18, 19, 20, 21],
        'cikis-kanallari': [15, 20],
        'bir-bir': [22, 23, 24],
        parametre: [25],
        ozet: [13, 23],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        'import torch.nn.functional as F',
        '',
        'torch.set_default_dtype(torch.float64)',
        'img = torch.tensor(RENKLI) * 1.0',
        'img = img.view(1, 64, 64, 3)',
        'x = img.permute(0, 3, 1, 2)',
        'x = F.avg_pool2d(x, 4) / 255',
        'conv = nn.Conv2d(3, 4, 3)',
        'bir = nn.Conv2d(3, 1, 1)',
        'W = torch.tensor(FILTRE)',
        'W = W.view(4, 3, 3, 3)',
        'B = torch.tensor(BIAS)',
        'G = torch.tensor([.299, .587, .114])',
        'G = G.view(1, 3, 1, 1)',
        'with torch.no_grad():',
        '    conv.weight.copy_(W)',
        '    conv.bias.copy_(B)',
        '    bir.weight.copy_(G)',
        '    bir.bias.zero_()',
        'h = conv(x)',
        'o, (r, c) = {kanal:t}, KONUM[{konum:t}]',
        'print(h.shape, h[0, o, r, c].item())',
        'gri = bir(x)',
        'print(gri[0, 0, r + 1, c + 1].item())',
        'n = sum(p.numel()',
        '        for p in conv.parameters())',
        'm = sum(p.numel()',
        '        for p in bir.parameters())',
        'print(n, m)',
      ],
      isaret: {
        renkli: [6, 7, 8, 9],
        kanallar: [8],
        'filtre-kirmizi': [10, 12, 13, 18],
        'filtre-yesil': [10, 12, 13, 18],
        'filtre-mavi': [10, 12, 13, 18],
        'filtre-kenar': [10, 12, 13, 18],
        carpim: [22, 23],
        toplam: [14, 19, 24],
        harita: [22, 24],
        'cikis-kanallari': [10, 24],
        'bir-bir': [11, 15, 16, 20, 21, 25, 26],
        parametre: [27, 28, 29, 30, 31],
        ozet: [10, 11],
      },
    },
  },
});
