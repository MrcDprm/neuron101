import type { StatePatch, Step } from '@root101/cekirdek';
import { aktivasyonOf, zincir } from '@/lib/derin-ag.ts';
import { konuTanimla, type Uretim, yamaBirlestir } from '@/lib/konu.ts';

// Her katmanda tek nöron olan zincir: bütün ağırlıklar aynı w, girdi x = 1, hedef t = 0. İleri geçişten sonra
// her nöronun eğimi gösterilir, sonra hata sondan başa nöron nöron taşınır. Gradyan her katmanda w · f′(z) ile
// çarpıldığı için ilk nörona ulaşan hata sonuncununkinin w · f′ çarpanlarının çarpımı katıdır.
export function hesapla(g: Readonly<Record<string, number>>) {
  const ad = aktivasyonOf(g['aktivasyon'] ?? 1);
  const w = g['w'] ?? 1;
  const L = Math.round(g['derinlik'] ?? 6);
  return { ad, w, L, ...zincir(ad, w, L) };
}

// Gidişat: ilk nöronun hatası sonuncununkinin dörtte birinden küçükse kaybolur, dört katından büyükse patlar.
export const gidis = (oran: number) => (oran < 0.25 ? 'kaybolur' : oran > 4 ? 'patlar' : 'dengede');

const Y = 150;
const xOf = (k: number, L: number) => 60 + (440 / L) * k;
const n = (k: number) => `dugum-n${k}`;

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const { L, w, a, egim, delta, gradyan } = h;
  const katmanlar = Array.from({ length: L }, (_, i) => i + 1);
  const dL = delta[L - 1] ?? 0;
  const d1 = delta[0] ?? 0;
  const oran = dL === 0 ? 0 : d1 / dL;
  const carpan = egim.map((e) => w * e);
  const deger = { w, L, aL: a[L] ?? 0, dL, d1 };
  const hesap = {
    a1: a[1] ?? 0,
    aL: a[L] ?? 0,
    C: h.kayip,
    egimL: egim[L - 1] ?? 0,
    cmin: Math.min(...carpan),
    cmax: Math.max(...carpan),
    dL,
    d1,
    oran,
    g1: gradyan[0] ?? 0,
    adim1: 0.1 * (gradyan[0] ?? 0),
  };
  const dugumler: StatePatch = Object.fromEntries([
    [n(0), { x: xOf(0, L), y: Y, deger: 1, ad: 'x', yer: 'ust' }],
    ...katmanlar.map((k) => [n(k), { x: xOf(k, L), y: Y, deger: '', ad: `a${k}`, yer: 'ust', bicim: 'kisa' }]),
  ]);
  const kenarlar = (etkin: (k: number) => boolean): StatePatch =>
    Object.fromEntries(katmanlar.map((k) => [`kenar-k${k}`, { a: `n${k - 1}`, b: `n${k}`, w, etkin: etkin(k) ? 1 : 0, kutu: 0 }]));
  const hepsi = (f: (k: number) => Record<string, number | string>): StatePatch => Object.fromEntries(katmanlar.map((k) => [n(k), f(k)]));
  const geri: Step[] = katmanlar
    .slice(0, -1)
    .reverse()
    .map((k): Step => ({
      id: `geri@${L - k}`,
      duration: 800,
      patch: yamaBirlestir(
        { [n(k + 1)]: { vurgu: 0 } },
        { [n(k)]: { deger: delta[k - 1] ?? 0, ad: `d${k}`, renk: 'pirinc', vurgu: 1 } },
        { [`kenar-k${k + 1}`]: { etkin: 1 } },
        { hesap: { k, dsonra: delta[k] ?? 0, egimk: egim[k - 1] ?? 0, dk: delta[k - 1] ?? 0 } },
      ),
    }));
  const steps: Step[] = [
    { id: 'zincir', duration: 700, patch: { ...dugumler, ...kenarlar(() => true), 'yazi-bilgi': { x: 280, y: 262, etiket: h.ad } } },
    { id: 'ileri', duration: 1000, patch: yamaBirlestir(hepsi((k) => ({ deger: a[k] ?? 0 })), { [n(L)]: { vurgu: 1 } }) },
    { id: 'turev', duration: 900, patch: hepsi((k) => ({ deger: egim[k - 1] ?? 0, ad: `f${k}`, vurgu: 0 })) },
    {
      id: 'cikti-hatasi',
      duration: 900,
      patch: yamaBirlestir(hepsi(() => ({ deger: '', ad: '' })), kenarlar(() => false), { [n(L)]: { deger: dL, ad: `d${L}`, renk: 'pirinc', vurgu: 1 } }),
    },
    ...geri,
    { id: `ilk-katman-${gidis(oran)}`, duration: 900, patch: { [n(1)]: { vurgu: 1 }, [n(0)]: { vurgu: 1 } } },
    { id: 'ozet', duration: 500, patch: { [n(1)]: { vurgu: 0 }, [n(0)]: { vurgu: 0 } } },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'derin-egitim',
  slug: 'kaybolan-gradyan',
  sira: 1,
  sahne: { tur: 'ag' },
  onKosul: ['sinir-agi/geri-yayilim', 'sinir-agi/aktivasyon'],
  ilgili: ['derin-egitim/baslangic-agirliklari', 'derin-egitim/batch-normalization'],
  girdiler: [
    { id: 'aktivasyon', min: 1, max: 3, adim: 1, varsayilan: 1 },
    { id: 'w', min: 0.5, max: 2, adim: 0.25, varsayilan: 1 },
    { id: 'derinlik', min: 2, max: 6, adim: 1, varsayilan: 6 },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [...h.a.slice(1), ...h.egim, ...h.delta];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'import math',
        '',
        'w, L, t = {w}, {derinlik:t}, 0.0',
        'akt = {aktivasyon:t}  # 1 sigmoid, 2 tanh, 3 ReLU',
        '',
        'def f(z):',
        '    if akt == 1:',
        '        return 1 / (1 + math.exp(-z))',
        '    if akt == 2:',
        '        return math.tanh(z)',
        '    return max(z, 0.0)',
        '',
        'def egim(z, a):',
        '    if akt == 1:',
        '        return a * (1 - a)',
        '    if akt == 2:',
        '        return 1 - a * a',
        '    return 1.0 if z > 0 else 0.0',
        '',
        'z, a = [], [1.0]',
        'for k in range(L):',
        '    z.append(w * a[-1])',
        '    a.append(f(z[-1]))',
        'e = [egim(z[k], a[k + 1])',
        '     for k in range(L)]',
        'd = [0.0] * L',
        'd[-1] = (a[-1] - t) * e[-1]',
        'for k in range(L - 2, -1, -1):',
        '    d[k] = d[k + 1] * w * e[k]',
        'print("ilk:", d[0], "son:", d[-1])',
      ],
      isaret: {
        zincir: [3, 4],
        ileri: [6, 7, 8, 9, 10, 11, 20, 21, 22, 23],
        turev: [13, 14, 15, 16, 17, 18, 24, 25],
        'cikti-hatasi': [26, 27],
        geri: [28, 29],
        'ilk-katman-kaybolur': [30],
        'ilk-katman-patlar': [30],
        'ilk-katman-dengede': [30],
        ozet: [27, 28, 29],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        '',
        'f = [torch.sigmoid, torch.tanh,',
        '     torch.relu][{aktivasyon:t} - 1]',
        'w = [torch.tensor({w},',
        '                  requires_grad=True)',
        '     for _ in range({derinlik:t})]',
        'a = torch.tensor(1.0)',
        'for wk in w:',
        '    a = f(wk * a)',
        'C = 0.5 * (a - 0.0) ** 2',
        'C.backward()',
        'for k, wk in enumerate(w, 1):',
        '    print(k, wk.grad.item())',
      ],
      isaret: {
        zincir: [3, 4, 5, 6, 7],
        ileri: [8, 9, 10],
        turev: [3, 4],
        'cikti-hatasi': [11, 12],
        geri: [12],
        'ilk-katman-kaybolur': [13, 14],
        'ilk-katman-patlar': [13, 14],
        'ilk-katman-dengede': [13, 14],
        ozet: [12, 13, 14],
      },
    },
  },
});
