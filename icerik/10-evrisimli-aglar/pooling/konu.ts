import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { C1, evrisim, girdi, havuzla, kanal, kaydir, ornek, relu, tensor } from '@/lib/evrisimli.ts';
import { haritaAdres, haritaYigini, rakamAdres, resimYamasi } from '@/lib/evrisimli-sahnesi.ts';
import { BOY, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Pooling: harita 2 × 2 pencerelere bölünür, her pencereden tek sayı kalır; max en büyüğünü, ortalama
// ortalamasını alır. Rakam bir piksel kayınca evrişim haritası da bir piksel kayar ve aynı yerdeki hücrelerin çoğu
// değişir; pooling'den sonra ise haritanın büyük kısmı aynı kalır. Rakam, örnek ve filtre bu etkinin açık
// göründüğü yerden seçildi: 1 rakamının ikinci örneği ve dikey çizgiyi bulan 1. filtre.
const VARSAYILAN = { tur: 0, kayma: 1 } as const;
const RAKAM = 1;
const SIRA = 1;
const FILTRE = 1;
const HARITA = 14;
const HAVUZ = 7;
// Bir hücrenin aynı kaldığı sayılan fark: iki haritanın en büyük değerinin onda biri.
const PAY = 0.1;

// Pencereyi gösteren ızgara: 2 × 2, 56 piksellik hücreler, sağ tarafın ortasında.
const PENCERE = { x: ORTA.sag - 56, y: 80, h: 56 } as const;

const iki = (x: number) => Number(x.toFixed(2));

// İki haritadan en az birinde sıfırdan büyük olan hücreler arasında, farkı paydan küçük kalanların yüzdesi.
function ayniOran(a: readonly number[], b: readonly number[], pay: number): number {
  let aktif = 0;
  let ayni = 0;
  a.forEach((x, i) => {
    const y = b[i]!;
    if (x > 0 || y > 0) {
      aktif++;
      if (Math.abs(x - y) <= pay) ayni++;
    }
  });
  return aktif === 0 ? 100 : (100 * ayni) / aktif;
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const tur = Math.min(1, Math.max(0, Math.round(g['tur'] ?? VARSAYILAN.tur)));
  const kayma = Math.min(3, Math.max(1, Math.round(g['kayma'] ?? VARSAYILAN.kayma)));
  const yontem: 'max' | 'ort' = tur === 0 ? 'max' : 'ort';
  const bayt = ornek(RAKAM, SIRA);
  const kayik = kaydir(bayt, kayma, 0);
  const r1 = relu(evrisim(girdi(bayt), C1));
  const r1k = relu(evrisim(girdi(kayik), C1));
  const a = kanal(r1, FILTRE);
  const b = kanal(r1k, FILTRE);
  const pa = havuzla(tensor(1, HARITA, HARITA, a), 2, yontem).v;
  const pb = havuzla(tensor(1, HARITA, HARITA, b), 2, yontem).v;
  const enBuyuk = Math.max(...a, ...b);
  const pay = PAY * enBuyuk;
  // Gösterilen pencere: pooling'li haritada en büyük değeri veren pencere.
  const secili = pa.indexOf(Math.max(...pa));
  const [ps, pc] = [Math.floor(secili / HAVUZ), secili % HAVUZ];
  const pencere = [0, 1].flatMap((i) => [0, 1].map((j) => a[(2 * ps + i) * HARITA + 2 * pc + j]!));
  return {
    tur,
    kayma,
    yontem,
    bayt,
    kayik,
    r1,
    a,
    b,
    pa,
    pb,
    enBuyuk,
    ps,
    pc,
    pencere,
    sonuc: pa[secili]!,
    haritaAyni: ayniOran(a, b, pay),
    havuzAyni: ayniOran(pa, pb, pay),
    toplamA: pa.reduce((t, v) => t + v, 0),
    toplamB: pb.reduce((t, v) => t + v, 0),
  };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { tur: h.tur, kayma: h.kayma, satir: h.ps, sutun: h.pc, once: 8 * HARITA * HARITA, sonra: 8 * HAVUZ * HAVUZ };
  const hesap = { pencere: h.sonuc, haritaAyni: h.haritaAyni, havuzAyni: h.havuzAyni };
  const M = h.enBuyuk;
  const sol = (src: string) => resimYamasi('sol', YER.sol.x, YER.sol.y, BOY, src);
  const sag = (src: string) => resimYamasi('sag', YER.sag.x, YER.sag.y, BOY, src);
  const harita = (v: readonly number[]) => haritaAdres(v, HARITA, HARITA, M);
  const havuz = (v: readonly number[]) => haritaAdres(v, HAVUZ, HAVUZ, M);
  const fark = (u: readonly number[], v: readonly number[]) => u.map((x, i) => x - v[i]!);
  const maxMi = h.tur === 0;
  // Harita 224 piksele 14 × 14 çizildiği için bir hücre 16, pooling'li haritada 32 piksel.
  const kutuHarita: StatePatch = { 'kutu-pencere': { x: YER.sol.x + h.pc * 32, y: YER.sol.y + h.ps * 32, w: 32, h: 32 } };
  const kutuHavuz: StatePatch = { 'kutu-havuz': { x: YER.sag.x + h.pc * 32, y: YER.sag.y + h.ps * 32, w: 32, h: 32 } };
  const enBuyukP = Math.max(1e-9, ...h.pencere);
  const altSil = { 'yazi-alt': null, 'yazi-altSol': null, 'yazi-altSag': null };
  // Sekiz kanalın hepsi: pooling her kanalı ayrı ayrı küçültür.
  const kanallar = Array.from({ length: 8 }, (_, k) => kanal(h.r1, k));
  const havuzlu = kanallar.map((v) => havuzla(tensor(1, HARITA, HARITA, v), 2, h.yontem).v);
  const kucukX = ORTA.sag - (4 * 25 + 3 * 8) / 2;
  const once = haritaYigini('once', kanallar, HARITA, { x: YER.sol.x, y: 108, boy: 50, aralik: 8, sutun: 4 });
  const sonra = haritaYigini('sonra', havuzlu, HAVUZ, { x: kucukX, y: 133, boy: 25, aralik: 8, sutun: 4 });

  const steps: Step[] = [
    { id: 'rakam', duration: 800, patch: { ...sol(rakamAdres(h.bayt)), ...yazi('sol', ORTA.sol, 'rakam') } },
    { id: 'harita', duration: 1000, patch: { ...sag(harita(h.a)), ...yazi('sag', ORTA.sag, 'harita') } },
    {
      id: maxMi ? 'pencere-max' : 'pencere-ort',
      duration: 1100,
      patch: {
        ...sol(harita(h.a)),
        ...kutuHarita,
        ...yazi('sol', ORTA.sol, 'harita'),
        'resim-sag': null,
        'izgara-pencere': { ...PENCERE, n: 2, m: 2, mod: 'isi', v: h.pencere.map((x) => iki(x / enBuyukP)).join(','), sayi: h.pencere.map(iki).join(',') },
        ...yazi('sag', ORTA.sag, 'pencere'),
        ...yazi('alt', ORTA.sag, maxMi ? 'sonucMax' : 'sonucOrt', 250),
      },
    },
    {
      id: 'havuz',
      duration: 1000,
      patch: { 'izgara-pencere': null, ...altSil, ...sag(havuz(h.pa)), ...kutuHavuz, ...yazi('sag', ORTA.sag, maxMi ? 'havuzMax' : 'havuzOrt') },
    },
    {
      id: 'kaydir',
      duration: 1000,
      patch: {
        'kutu-pencere': null,
        'kutu-havuz': null,
        ...sol(rakamAdres(h.kayik)),
        ...sag(harita(h.b)),
        ...yazi('sol', ORTA.sol, 'kayikRakam'),
        ...yazi('sag', ORTA.sag, 'kayikHarita'),
      },
    },
    {
      id: 'harita-fark',
      duration: 1100,
      patch: { ...sol(harita(h.a)), ...yazi('sol', ORTA.sol, 'onceHarita'), ...yazi('alt', 280, 'haritaAyni', 304) },
    },
    {
      id: h.havuzAyni - h.haritaAyni >= 20 ? 'havuz-fark' : 'havuz-fark-kayar',
      duration: 1100,
      patch: {
        ...sol(havuz(h.pa)),
        ...sag(havuz(h.pb)),
        ...yazi('sol', ORTA.sol, 'onceHavuz'),
        ...yazi('sag', ORTA.sag, 'kayikHavuz'),
        ...yazi('alt', 280, 'havuzAyni', 304),
      },
    },
    {
      id: 'fark',
      duration: 1100,
      patch: {
        ...sol(harita(fark(h.b, h.a))),
        ...sag(havuz(fark(h.pb, h.pa))),
        ...yazi('sol', ORTA.sol, 'haritaFark'),
        ...yazi('sag', ORTA.sag, 'havuzFark'),
        'yazi-alt': null,
        ...yazi('altSol', ORTA.sol, 'haritaAyniKisa', 304),
        ...yazi('altSag', ORTA.sag, 'havuzAyniKisa', 304),
      },
    },
    {
      id: 'boyut',
      duration: 1100,
      patch: {
        'resim-sol': null,
        'resim-sag': null,
        ...once,
        ...sonra,
        ...yazi('sol', ORTA.sol, 'boyutOnce'),
        ...yazi('sag', ORTA.sag, 'boyutSonra'),
        ...yazi('altSol', ORTA.sol, 'sayiOnce', 304),
        ...yazi('altSag', ORTA.sag, 'sayiSonra', 304),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'pooling',
  sira: 3,
  sahne: { tur: 'piksel' },
  onKosul: ['evrisimli-aglar/evrisim-katmani', 'evrisimli-aglar/stride-padding'],
  ilgili: ['evrisimli-aglar/katmanlar-ne-gorur', 'evrisimli-aglar/veri-artirma', 'goruntu-isleme/ornekleme'],
  girdiler: [
    { id: 'tur', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.tur },
    { id: 'kayma', min: 1, max: 3, adim: 1, varsayilan: VARSAYILAN.kayma },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.haritaAyni, h.havuzAyni, h.sonuc, h.toplamA, h.toplamB];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'def harita(b):',
        '    x = np.array(b, float) / 255',
        '    W = np.array(W1).reshape(8, 3, 3)',
        '    h = np.zeros((14, 14))',
        '    for i in range(14):',
        '        for j in range(14):',
        '            q = x[i:i + 3, j:j + 3]',
        '            h[i, j] = (q * W[1]).sum()',
        '    return np.maximum(h + B1[1], 0)',
        '',
        'def havuz(h, tur):',
        '    q = h.reshape(7, 2, 7, 2)',
        '    if tur == 0:',
        '        return q.max(axis=(1, 3))',
        '    return q.mean(axis=(1, 3))',
        '',
        'd = {kayma:t}',
        'b = np.array(rakam(1, 1))',
        'k = np.zeros_like(b)',
        'k[:, d:] = b[:, :16 - d]',
        'a, c = harita(b), harita(k)',
        'pa = havuz(a, {tur:t})',
        'pc = havuz(c, {tur:t})',
        'tol = 0.1 * max(a.max(), c.max())',
        'def ayni(u, v):',
        '    m = (u > 0) | (v > 0)',
        '    e = abs(u - v) <= tol',
        '    return 100 * e[m].mean()',
        'print(ayni(a, c), ayni(pa, pc))',
        'print(pa.max())',
      ],
      isaret: {
        rakam: [20],
        harita: [3, 4, 5, 6, 7, 8, 9, 10, 11],
        'pencere-max': [14, 15, 16],
        'pencere-ort': [14, 17],
        havuz: [13, 24, 32],
        kaydir: [19, 21, 22, 23],
        'harita-fark': [26, 27, 28, 29, 30, 31],
        'havuz-fark': [25, 31],
        'havuz-fark-kayar': [25, 31],
        fark: [29, 31],
        boyut: [14],
        ozet: [24],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        '',
        'torch.set_default_dtype(torch.float64)',
        'conv = nn.Conv2d(1, 8, 3)',
        'W = torch.tensor(W1).view(8, 1, 3, 3)',
        'with torch.no_grad():',
        '    conv.weight.copy_(W)',
        '    conv.bias.copy_(torch.tensor(B1))',
        'if {tur:t} == 0:',
        '    pool = nn.MaxPool2d(2)',
        'else:',
        '    pool = nn.AvgPool2d(2)',
        'b = torch.tensor(rakam(1, 1)) / 255',
        'k = torch.roll(b, {kayma:t}, dims=1)',
        'x = torch.stack([b, k]).unsqueeze(1)',
        'a = torch.relu(conv(x))[:, 1]',
        'p = pool(a.unsqueeze(1))[:, 0]',
        'print(a.shape, p.shape)',
        'print(p[0].max().item())',
        'd = (p[0] - p[1]).abs()',
        'print(d.max().item())',
      ],
      isaret: {
        rakam: [14],
        harita: [5, 6, 7, 8, 9, 17],
        'pencere-max': [11],
        'pencere-ort': [13],
        havuz: [18, 19, 20],
        kaydir: [15, 16],
        'harita-fark': [17],
        'havuz-fark': [18, 21],
        'havuz-fark-kayar': [18, 21],
        fark: [21, 22],
        boyut: [19],
        ozet: [10, 11, 12, 13],
      },
    },
  },
});
