import type { StatePatch, Step } from '@root101/cekirdek';
import { BASLANGIC, gidisOf, katmanIstatistigi, kuralOf } from '@/lib/derin-ag.ts';
import { konuTanimla, type Uretim, yamaBirlestir } from '@/lib/konu.ts';

// 6 katmanlı, katman başına 32 nöronlu bir ağa 64 örnek girer. Ağırlıklar seçilen kuralın sapmasıyla çekilir.
// Çubuklar önce her katmanın çıktısının sapmasını, sonra geri yayılımda her katmanın hatasının sapmasını gösterir.
export function hesapla(g: Readonly<Record<string, number>>) {
  const kural = kuralOf(g['kural'] ?? 1);
  const ad = (g['aktivasyon'] ?? 1) >= 2 ? 'relu' : 'tanh';
  return { kural, ad, ...katmanIstatistigi(kural, ad) };
}

const L = BASLANGIC.katman;
const katmanlar = Array.from({ length: L + 1 }, (_, k) => k);
// Eksen en büyük çubuğun biraz üstünde biter; çubuğun üstündeki sayı sahneden taşmasın.
const ust = (degerler: readonly number[]) => Math.max(...degerler) * 1.15;

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const { ileri, geri } = h;
  const s = (k: number) => ileri[k] ?? 0;
  const g = (k: number) => geri[k - 1] ?? 0;
  const deger = { sigma: h.sigma };
  const hesap = {
    sigma: h.sigma,
    ...Object.fromEntries(katmanlar.map((k) => [`s${k}`, s(k)])),
    ...Object.fromEntries(katmanlar.slice(1).map((k) => [`g${k}`, g(k)])),
    z1: h.toplam[0] ?? 0,
    tahmin: h.sigma * Math.sqrt(BASLANGIC.noron) * s(0),
    ileriOran: h.ileriOran,
    geriOran: h.geriOran,
    doyanYuzde: Math.round(h.doyan * 100),
  };
  // Çubuk: görünmeyen çubuğun yüksekliği sıfırdır ve üstünde sayı yazmaz.
  const cubuk = (k: number, deger: number | null, vurgu = 0): StatePatch => ({
    [`cubuk-${k}`]: deger === null ? { h: 0, ust: '', vurgu: 0, opacity: 0 } : { h: deger, ust: deger, vurgu, opacity: 1 },
  });
  const cubuklar = (f: (k: number) => StatePatch): StatePatch => Object.assign({}, ...katmanlar.map(f)) as StatePatch;
  const kurulum: StatePatch = Object.fromEntries(
    katmanlar.map((k) => [`cubuk-${k}`, { x: k, h: 0, etiket: `k${k}`, vurgu: 0, ust: '', bicim: 'kisa', opacity: 0 }]),
  );
  const steps: Step[] = [
    {
      id: 'girdi',
      duration: 700,
      patch: yamaBirlestir(kurulum, { grafik: { xMin: 0, xMax: L, yMax: ust([s(0)]), xEtiket: 'katman' } }, cubuk(0, s(0), 1)),
    },
    { id: 'katman', duration: 900, patch: { grafik: { yMax: ust([s(0), s(1)]) }, ...cubuk(0, s(0)), ...cubuk(1, s(1), 1) } },
    {
      id: `ileri-${gidisOf(h.ileriOran, h.doyan)}`,
      duration: 1100,
      patch: { grafik: { yMax: ust(ileri) }, ...cubuklar((k) => cubuk(k, s(k), k === L ? 1 : 0)) },
    },
    {
      id: 'geri-baslangic',
      duration: 900,
      patch: { grafik: { yMax: ust([g(L)]), xEtiket: 'katmanGeri' }, ...cubuklar((k) => cubuk(k, k === L ? g(L) : null, 1)) },
    },
    {
      id: `geri-${gidisOf(h.geriOran)}`,
      duration: 1100,
      patch: { grafik: { yMax: ust(geri) }, ...cubuklar((k) => cubuk(k, k === 0 ? null : g(k), k === 1 ? 1 : 0.5)) },
    },
    { id: 'ozet', duration: 500, patch: { ...cubuklar((k) => cubuk(k, k === 0 ? null : g(k), 0.5)) } },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'derin-egitim',
  slug: 'baslangic-agirliklari',
  sira: 2,
  sahne: { tur: 'grafik' },
  onKosul: ['derin-egitim/kaybolan-gradyan', 'matematik/dagilimlar'],
  ilgili: ['derin-egitim/batch-normalization', 'sinir-agi/aktivasyon'],
  girdiler: [
    { id: 'kural', min: 1, max: 4, adim: 1, varsayilan: 1 },
    { id: 'aktivasyon', min: 1, max: 2, adim: 1, varsayilan: 1 },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [...h.ileri, ...h.geri];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'import math, random',
        '',
        'n, L, m = 32, 6, 64',
        'kural, akt = {kural:t}, {aktivasyon:t}',
        's = [0.01, 1.0, math.sqrt(1 / n),',
        '     math.sqrt(2 / n)][kural - 1]',
        '',
        'def f(z):',
        '    if akt == 1:',
        '        return math.tanh(z)',
        '    return max(z, 0.0)',
        '',
        'def egim(a):',
        '    if akt == 1:',
        '        return 1 - a * a',
        '    return 1.0 if a > 0 else 0.0',
        '',
        'def rastgele(a, b, s):',
        '    return [[random.gauss(0, s)',
        '             for _ in range(b)]',
        '            for _ in range(a)]',
        '',
        'def carp(A, B):',
        '    return [[sum(x * y for x, y',
        '                 in zip(r, c))',
        '             for c in zip(*B)]',
        '            for r in A]',
        '',
        'def sapma(M):',
        '    v = [x for r in M for x in r]',
        '    o = sum(v) / len(v)',
        '    q = sum((x - o) ** 2 for x in v)',
        '    return math.sqrt(q / len(v))',
        '',
        'random.seed(1)',
        'hs = [rastgele(m, n, 1.0)]',
        'Ws = [rastgele(n, n, s)',
        '      for _ in range(L)]',
        'for W in Ws:',
        '    z = carp(hs[-1], W)',
        '    hs.append([[f(x) for x in r]',
        '               for r in z])',
        'for k, h in enumerate(hs):',
        '    print("ileri", k, sapma(h))',
        '',
        'd = rastgele(m, n, 1.0)',
        'for k in range(L - 1, -1, -1):',
        '    print("geri", k + 1, sapma(d))',
        '    if k == 0:',
        '        break',
        '    g = carp(d, list(zip(*Ws[k])))',
        '    d = [[x * egim(a) for x, a',
        '          in zip(gr, hr)]',
        '         for gr, hr in zip(g, hs[k])]',
      ],
      isaret: {
        girdi: [3, 4, 5, 6, 35, 36],
        katman: [23, 24, 25, 26, 27, 39, 40, 41, 42],
        'ileri-soner': [43, 44],
        'ileri-buyur': [43, 44],
        'ileri-doyar': [8, 9, 10, 43, 44],
        'ileri-korunur': [43, 44],
        'geri-baslangic': [46],
        'geri-soner': [47, 48, 51, 52, 53, 54],
        'geri-buyur': [47, 48, 51, 52, 53, 54],
        'geri-korunur': [47, 48, 51, 52, 53, 54],
        ozet: [5, 6],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torch import nn',
        '',
        'kural = {kural:t}',
        'f = [torch.tanh, torch.relu][{aktivasyon:t} - 1]',
        '',
        'torch.manual_seed(1)',
        'h = torch.randn(64, 32,',
        '                requires_grad=True)',
        'zs = []',
        'for k in range(6):',
        '    W = torch.empty(32, 32)',
        '    if kural == 3:',
        '        nn.init.xavier_normal_(W)',
        '    elif kural == 4:',
        '        nn.init.kaiming_normal_(W)',
        '    else:',
        '        s = [0.01, 1.0][kural - 1]',
        '        nn.init.normal_(W, 0.0, s)',
        '    z = h @ W',
        '    z.retain_grad()',
        '    zs.append(z)',
        '    h = f(z)',
        '    print(k + 1, h.std().item())',
        'z.backward(torch.randn_like(z))',
        'for k, z in enumerate(zs, 1):',
        '    print(k, z.grad.std().item())',
      ],
      isaret: {
        girdi: [4, 7, 8, 9, 12, 13, 14, 15, 16, 17, 18, 19],
        katman: [20, 23],
        'ileri-soner': [11, 23, 24],
        'ileri-buyur': [11, 23, 24],
        'ileri-doyar': [5, 23, 24],
        'ileri-korunur': [11, 23, 24],
        'geri-baslangic': [25],
        'geri-soner': [26, 27],
        'geri-buyur': [26, 27],
        'geri-korunur': [26, 27],
        ozet: [13, 14, 15, 16],
      },
    },
  },
});
