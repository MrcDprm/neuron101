import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, yamaBirlestir, type Uretim } from '@/lib/konu.ts';
import { C1, evrisim, girdi, kanal, ornek, relu } from '@/lib/evrisimli.ts';
import { haritaAdres, haritaYigini, rakamAdres, resimYamasi } from '@/lib/evrisimli-sahnesi.ts';
import { buyutec, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Evrişim katmanı: 9. ünitedeki evrişimin aynısı, ama çekirdeğin sayıları elle seçilmedi, eğitimde öğrenildi.
// Katmanda sekiz filtre var; her biri rakamın üstünde gezer ve bir harita üretir. Toplama bir bias eklenir ve
// ReLU eksileri sıfırlar. Dolgu yoktur: 16 × 16 girdiden 14 × 14 harita çıkar.
const VARSAYILAN = { rakam: 3, filtre: 6, satir: 12, sutun: 3 } as const;
const HARITA = 14;

// Sağ taraf: solda girdideki 3 × 3 komşuluk, sağda filtre, 36 piksellik hücreler; aralarında çarpı işareti.
const HUCRE = 36;
const KOMSU = { x: 312, y: 64 } as const;
const FILTRE = { x: 446, y: 64 } as const;
const ORTA_KOMSU = KOMSU.x + (3 * HUCRE) / 2;
const ORTA_FILTRE = FILTRE.x + (3 * HUCRE) / 2;
const ARA_X = (KOMSU.x + 3 * HUCRE + FILTRE.x) / 2;
// Sekiz harita: dört sütun, iki satır.
const YIGIN = { x: 312, y: 64, boy: 50, aralik: 8, sutun: 4 } as const;

const iki = (x: number) => Number(x.toFixed(2));
// Filtre hücresinde iki ondalıklı eksi sayı 36 piksele sığmaz, bu yüzden ağırlıklar tek ondalıkla yazılır.
const bir = (x: number) => Number(x.toFixed(1));

export function hesapla(g: Readonly<Record<string, number>>) {
  const rakam = Math.min(9, Math.max(0, Math.round(g['rakam'] ?? VARSAYILAN.rakam)));
  const f = Math.min(7, Math.max(0, Math.round(g['filtre'] ?? VARSAYILAN.filtre)));
  const satir = Math.min(HARITA - 1, Math.max(0, Math.round(g['satir'] ?? VARSAYILAN.satir)));
  const sutun = Math.min(HARITA - 1, Math.max(0, Math.round(g['sutun'] ?? VARSAYILAN.sutun)));
  const bayt = ornek(rakam);
  const x = girdi(bayt);
  const h = evrisim(x, C1);
  const a = relu(h);
  const w = C1.w.slice(f * 9, f * 9 + 9);
  const komsu = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => x.v[(satir + i) * x.w + sutun + j]!));
  const carpim = komsu.map((v, i) => v * w[i]!);
  const z = h.v[f * HARITA * HARITA + satir * HARITA + sutun]!;
  const harita = kanal(h, f);
  const aktif = a.v.filter((v) => v > 0).length;
  return {
    rakam,
    f,
    satir,
    sutun,
    bayt,
    h,
    a,
    w,
    komsu,
    carpim,
    toplam: carpim.reduce((t, v) => t + v, 0),
    bias: C1.b[f]!,
    z,
    relu: Math.max(0, z),
    enBuyuk: Math.max(...harita),
    enKucuk: Math.min(...harita),
    aktif,
    aktifOran: (100 * aktif) / a.v.length,
    parametre: C1.w.length + C1.b.length,
  };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { rakam: h.rakam, filtre: h.f, satir: h.satir, sutun: h.sutun, girdiSatir: h.satir + 1, girdiSutun: h.sutun + 1, parametre: h.parametre };
  const hesap = {
    toplam: h.toplam,
    bias: h.bias,
    z: h.z,
    relu: h.relu,
    enBuyuk: h.enBuyuk,
    enKucuk: h.enKucuk,
    aktifOran: h.aktifOran,
    tamBagli: 256 * 8 * HARITA * HARITA + 8 * HARITA * HARITA,
  };
  // Rakam ters tonla çizilir: kalem mürekkep, boşluk kağıt. Büyüteçteki sayılar ağın gördüğü 0-1 arası değerdir.
  const gosterim = { n: 16, m: 16, v: h.bayt.map((b) => 255 - b) };
  const enBuyukW = Math.max(...h.w.map(Math.abs));
  const komsuluk = (carpim: boolean): StatePatch => {
    const enBuyukP = Math.max(1e-9, ...h.carpim.map(Math.abs));
    return yamaBirlestir(buyutec(gosterim, h.satir + 1, h.sutun + 1, { k: 3, yer: KOMSU, h: HUCRE, sayi: h.komsu.map(iki) }), {
      'izgara-buyutec': carpim ? { mod: 'isi', v: h.carpim.map((x) => iki(x / enBuyukP)).join(','), sayi: h.carpim.map(iki).join(',') } : {},
    });
  };
  const filtre: StatePatch = {
    'izgara-filtre': { x: FILTRE.x, y: FILTRE.y, h: HUCRE, n: 3, mod: 'isi', v: h.w.map((x) => iki(x / enBuyukW)).join(','), sayi: h.w.map(bir).join(',') },
  };
  const sonuc = (ust: string, alt: string) => ({ ...yazi('ust', ARA_X, ust, 200), ...yazi('alt', ARA_X, alt, 226) });
  const sagTemizle = { 'izgara-buyutec': null, buyutec: null, 'izgara-filtre': null, 'yazi-filtre': null, 'yazi-carp': null, 'yazi-ust': null, 'yazi-alt': null };
  const enBuyukH = Math.max(...h.h.v.map(Math.abs));
  const steps: Step[] = [
    { id: 'rakam', duration: 800, patch: { ...resimYamasi('rakam', YER.sol.x, YER.sol.y, 224, rakamAdres(h.bayt)), ...yazi('sol', ORTA.sol, 'rakam') } },
    { id: 'filtre', duration: 1000, patch: { ...filtre, ...yazi('filtre', ORTA_FILTRE, 'filtre') } },
    { id: 'komsuluk', duration: 900, patch: { ...komsuluk(false), ...yazi('sag', ORTA_KOMSU, 'komsuluk'), ...yazi('carp', ARA_X, '×', 128) } },
    { id: 'carpim', duration: 1000, patch: { ...komsuluk(true), ...yazi('sag', ORTA_KOMSU, 'carpimlar') } },
    { id: 'toplam', duration: 1000, patch: sonuc('toplam', 'z') },
    { id: h.z > 0 ? 'relu' : 'relu-sifir', duration: 900, patch: sonuc('z', 'relu') },
    {
      id: 'harita',
      duration: 1100,
      patch: {
        ...sagTemizle,
        'yazi-sag': null,
        ...resimYamasi('harita', YER.sag.x, YER.sag.y, 224, haritaAdres(kanal(h.h, h.f), HARITA, HARITA, enBuyukH)),
        ...yazi('harita', ORTA.sag, 'harita'),
        // Haritadaki seçili piksel: 14 × 14 harita 224 piksele çizildiği için her piksel 16 piksel.
        'kutu-piksel': { x: YER.sag.x + h.sutun * 16, y: YER.sag.y + h.satir * 16, w: 16, h: 16 },
      },
    },
    {
      id: 'relu-harita',
      duration: 1000,
      patch: { ...resimYamasi('harita', YER.sag.x, YER.sag.y, 224, haritaAdres(kanal(h.a, h.f), HARITA, HARITA, enBuyukH)), ...yazi('harita', ORTA.sag, 'reluHarita') },
    },
    {
      id: 'kanallar',
      duration: 1100,
      patch: {
        'resim-harita': null,
        'yazi-harita': null,
        'kutu-piksel': null,
        ...haritaYigini('kanal', Array.from({ length: 8 }, (_, k) => kanal(h.a, k)), HARITA, YIGIN),
        'kutu-secili': { x: YIGIN.x + (h.f % 4) * (YIGIN.boy + YIGIN.aralik) - 3, y: YIGIN.y + Math.floor(h.f / 4) * (YIGIN.boy + YIGIN.aralik) - 3, w: YIGIN.boy + 6, h: YIGIN.boy + 6 },
        ...yazi('kanallar', ORTA.sag, 'kanallar', 210),
      },
    },
    { id: 'parametre', duration: 1000, patch: { 'kutu-secili': null, ...yazi('parametre', ORTA.sag, 'parametre', 250), ...yazi('tamBagli', ORTA.sag, 'tamBagli', 280) } },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'evrisim-katmani',
  sira: 1,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/evrisim', 'sinir-agi/rakam-tanima'],
  ilgili: ['evrisimli-aglar/kanallar', 'evrisimli-aglar/katmanlar-ne-gorur', 'goruntu-isleme/kenar-bulma'],
  girdiler: [
    { id: 'rakam', min: 0, max: 9, adim: 1, varsayilan: VARSAYILAN.rakam },
    { id: 'filtre', min: 0, max: 7, adim: 1, varsayilan: VARSAYILAN.filtre },
    { id: 'satir', min: 0, max: HARITA - 1, adim: 1, varsayilan: VARSAYILAN.satir },
    { id: 'sutun', min: 0, max: HARITA - 1, adim: 1, varsayilan: VARSAYILAN.sutun },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.z, h.relu, h.enBuyuk, h.enKucuk, h.aktif, h.parametre];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'x = np.array(rakam({rakam:t}), float)',
        'x = x / 255',
        'W = np.array(W1).reshape(8, 3, 3)',
        'b = np.array(B1)',
        'f = {filtre:t}',
        'r, c = {satir:t}, {sutun:t}',
        'p = x[r:r + 3, c:c + 3]',
        'print(p * W[f])',
        'z = (p * W[f]).sum() + b[f]',
        'print(z, max(0, z))',
        'h = np.zeros((8, 14, 14))',
        'for k in range(8):',
        '    for i in range(14):',
        '        for j in range(14):',
        '            q = x[i:i + 3, j:j + 3]',
        '            t = (q * W[k]).sum()',
        '            h[k, i, j] = t + b[k]',
        'a = np.maximum(h, 0)',
        'print(h[f].max(), h[f].min())',
        'print((a > 0).sum())',
        'print(W.size + b.size)',
      ],
      isaret: {
        rakam: [3, 4],
        filtre: [5, 7],
        komsuluk: [8, 9],
        carpim: [10],
        toplam: [11],
        relu: [12],
        'relu-sifir': [12],
        harita: [13, 14, 15, 16, 17, 18, 19],
        'relu-harita': [20, 21],
        kanallar: [14, 22],
        parametre: [6, 23],
        ozet: [19, 20],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        '',
        'torch.set_default_dtype(torch.float64)',
        'x = torch.tensor(rakam({rakam:t})) / 255',
        'x = x.reshape(1, 1, 16, 16)',
        'conv = nn.Conv2d(1, 8, 3)',
        'W = torch.tensor(W1).view(8, 1, 3, 3)',
        'with torch.no_grad():',
        '    conv.weight.copy_(W)',
        '    conv.bias.copy_(torch.tensor(B1))',
        'h = conv(x)',
        'a = torch.relu(h)',
        'f, r, c = {filtre:t}, {satir:t}, {sutun:t}',
        'print(h[0, f, r, c].item())',
        'print(h.shape)',
        'print((a > 0).sum().item())',
        'n = sum(p.numel()',
        '        for p in conv.parameters())',
        'print(n)',
      ],
      isaret: {
        rakam: [4, 5, 6],
        filtre: [7, 8, 10],
        komsuluk: [14],
        carpim: [12],
        toplam: [11, 12, 15],
        relu: [13, 15],
        'relu-sifir': [13, 15],
        harita: [12, 16],
        'relu-harita': [13],
        kanallar: [13, 17],
        parametre: [18, 19, 20],
        ozet: [7],
      },
    },
  },
});
