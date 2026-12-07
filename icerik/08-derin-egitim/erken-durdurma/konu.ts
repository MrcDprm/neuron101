import type { StatePatch, Step } from '@root101/cekirdek';
import { AG, agiEgit, enKucukYer, erkenDurdur, type Egitim } from '@/lib/duzenlilestirme.ts';
import { konuTanimla, type Uretim, type VeriTanimi } from '@/lib/konu.ts';

// Kayıp grafiği: yatay eksen epok, dikey eksen kayıp; ikisi de logaritmik. Eğitim kaybı birkaç yüzden 0,0001'in
// altına iner, ilk epoklar ile son epoklar ancak logaritmik eksende birlikte okunur. Taban 0,001: 99 tohumun hiçbirinde
// doğrulama kaybı bunun altına inmez, işaretler hep grafiğin içinde durur. Eğitim kaybının 0,001'in altı tabanda
// çizilir.
export const SAHNE: VeriTanimi = { xMin: 1, xMax: AG.epok, yMin: 0.001, yMax: 1000, xAdim: 1, yAdim: 1, xLog: true, yLog: true };

// Eğriler bu epoklardaki kayıpları birleştiren doğru parçalarıdır: logaritmik eksende eşit aralıklı 61 epok; en iyi
// epok, durma epoku ve gerçek dip de araya eklenir ki işaretler eğrinin üstünde dursun.
const LOG_EPOKLAR = Array.from({ length: 61 }, (_, i) => Math.round(10 ** ((3 * i) / 60)));

// Bir tohumun eğitimi sürgüyle sabır değişince yeniden yapılmasın diye saklanır.
const egitimler = new Map<number, Egitim>();
function egitimOf(tohum: number): Egitim {
  let e = egitimler.get(tohum);
  if (!e) {
    e = agiEgit(tohum);
    egitimler.set(tohum, e);
  }
  return e;
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const tohum = Math.round(g['tohum'] ?? 6);
  const sabir = Math.round(g['sabir'] ?? 20);
  const { egitim, dogrulama } = egitimOf(tohum);
  const { enIyi, dur, durdu } = erkenDurdur(dogrulama, sabir);
  // Eğitim hiç durmasaydı doğrulama kaybının en küçük olduğu epok.
  const gercek = enKucukYer(dogrulama);
  return { tohum, sabir, egitim, dogrulama, enIyi, dur, durdu, gercek };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  // Sabır en çok 300 epok: denenen 99 tohumun hepsinde eğitim 1000. epoktan önce durur, bunu bir test denetler.
  const { egitim, dogrulama, enIyi, dur, gercek } = h;
  const son = AG.epok;
  // Tümsek: eğitim durdu, ama doğrulama kaybı sonradan en iyisinin de altına indi.
  const kacti = (dogrulama[gercek] ?? 0) < (dogrulama[enIyi] ?? 0);
  const epoklar = [...new Set([...LOG_EPOKLAR, Math.max(1, enIyi), dur, Math.max(1, gercek)])].sort((a, b) => a - b);

  // [ilk, son] aralığındaki parçalar: parca-e-<a> eğitim, parca-v-<a> doğrulama, a. epoktan bir sonraki örnek epoka.
  const parcalar = (ilk: number, bitis: number, opacity = 1): StatePatch => {
    const patch: Record<string, Record<string, number | string>> = {};
    for (let i = 0; i + 1 < epoklar.length; i++) {
      const [a, b] = [epoklar[i]!, epoklar[i + 1]!];
      if (a < ilk || b > bitis) continue;
      patch[`parca-e-${a}`] = { x0: a, y0: egitim[a] ?? 0, x: b, y: egitim[b] ?? 0, renk: 'murekkep', kesik: 0, opacity };
      patch[`parca-v-${a}`] = { x0: a, y0: dogrulama[a] ?? 0, x: b, y: dogrulama[b] ?? 0, renk: 'gol', kesik: 0, opacity };
    }
    return patch;
  };
  // İki eğrinin ucu: eğitimin o anda vardığı epok, adıyla.
  const uclar = (e: number): StatePatch => ({
    'nokta-e': { x: e, y: egitim[e] ?? 0, renk: 'murekkep', etiket: 'egitim', yer: 'alt' },
    'nokta-v': { x: e, y: dogrulama[e] ?? 0, renk: 'gol', etiket: 'dogrulama' },
  });

  const deger = { sabir: h.sabir, tohum: h.tohum };
  const hesap = {
    sabir: h.sabir,
    tohum: h.tohum,
    e1: egitim[1] ?? 0,
    v1: dogrulama[1] ?? 0,
    enIyi,
    eEnIyi: egitim[enIyi] ?? 0,
    vEnIyi: dogrulama[enIyi] ?? 0,
    dur,
    eDur: egitim[dur] ?? 0,
    vDur: dogrulama[dur] ?? 0,
    gercek,
    gV: dogrulama[gercek] ?? 0,
    eSon: egitim[son] ?? 0,
    vSon: dogrulama[son] ?? 0,
    kat: (dogrulama[son] ?? 0) / Math.max(1e-12, dogrulama[enIyi] ?? 1),
  };
  const enIyiNokta = { x: Math.max(1, enIyi), y: dogrulama[enIyi] ?? 0, renk: 'rota', sekil: 'kare', etiket: 'enIyi', yer: 'alt' };
  const steps: Step[] = [
    { id: 'ag', duration: 700, patch: uclar(1) },
    { id: 'iniyor', duration: 1100, patch: { ...parcalar(1, Math.max(1, enIyi)), ...uclar(Math.max(1, enIyi)) } },
    {
      id: 'sabir',
      duration: 1100,
      patch: {
        ...parcalar(Math.max(1, enIyi), dur),
        ...uclar(dur),
        'nokta-eniyi': enIyiNokta,
        'parca-dur': { x0: dur, y0: SAHNE.yMin, x: dur, y: SAHNE.yMax, renk: 'rota', kesik: 1, etiket: 'dur' },
      },
    },
    {
      id: kacti ? 'devam-kacti' : 'devam',
      duration: 1100,
      patch: {
        ...parcalar(dur, son, 0.35),
        ...(kacti ? { 'nokta-gercek': { x: Math.max(1, gercek), y: dogrulama[gercek] ?? 0, renk: 'pirinc', sekil: 'kare', etiket: 'gercek', yer: 'alt' } } : {}),
      },
    },
    { id: 'geri', duration: 800, patch: { ...uclar(Math.max(1, enIyi)), 'nokta-eniyi': { merkez: 1 } } },
    { id: 'ozet', duration: 500 },
  ];
  const uyari = kacti ? 'erken' : undefined;
  return { timeline: { initial: { deger, hesap }, steps }, ...(uyari ? { uyari } : {}) };
}

// Defterin karşılaştırdığı epoklar.
export const DEFTER_EPOKLARI = [0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000] as const;

export default konuTanimla({
  unite: 'derin-egitim',
  slug: 'erken-durdurma',
  sira: 9,
  sahne: { tur: 'veri', veri: SAHNE },
  onKosul: ['derin-egitim/adam', 'ornekten-ogrenmek/asiri-ogrenme'],
  ilgili: ['derin-egitim/duzenlilestirme', 'derin-egitim/dropout'],
  girdiler: [
    { id: 'sabir', min: 5, max: 300, adim: 5, varsayilan: 20 },
    { id: 'tohum', min: 1, max: 99, adim: 1, varsayilan: 6 },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [
        h.enIyi,
        h.dur,
        h.durdu ? 1 : 0,
        h.gercek,
        ...DEFTER_EPOKLARI.flatMap((e) => [h.egitim[e] ?? 0, h.dogrulama[e] ?? 0]),
        h.egitim[h.enIyi] ?? 0,
        h.dogrulama[h.enIyi] ?? 0,
        h.dogrulama[h.dur] ?? 0,
      ];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'x = np.array([12, 15, 18, 20,',
        '              23, 26, 29, 32])',
        'y = np.array([25, 26, 35, 33,',
        '              42, 48, 48, 56])',
        'xd = np.array([16, 25, 31])',
        'yd = np.array([30, 44, 52])',
        't, u = (x - 22) / 5, (y - 40) / 10',
        'td = (xd - 22) / 5',
        'ud = (yd - 40) / 10',
        '',
        'rng = np.random.default_rng({tohum:t})',
        's = 8 ** -0.5',
        'p = [rng.uniform(-2, 2, 8),',
        '     rng.uniform(-2, 2, 8),',
        '     rng.uniform(-s, s, 8),',
        '     rng.uniform(-s, s, 1)]',
        'm = [np.zeros_like(a) for a in p]',
        'v = [np.zeros_like(a) for a in p]',
        '',
        'def ileri(t):',
        '    h = np.tanh(np.outer(t, p[0])',
        '                + p[1])',
        '    return h, h @ p[2] + p[3][0]',
        '',
        'def kayip(t, u):',
        '    o = ileri(t)[1]',
        '    return 100 * np.mean((o - u) ** 2)',
        '',
        'def adam(i, g, e):',
        '    m[i] = .9 * m[i] + .1 * g',
        '    v[i] = .999 * v[i] + .001 * g * g',
        '    mh = m[i] / (1 - .9 ** e)',
        '    vh = v[i] / (1 - .999 ** e)',
        '    p[i] -= .05 * mh / (',
        '        np.sqrt(vh) + 1e-8)',
        '',
        'en_iyi, sayac = np.inf, 0',
        'for e in range(1, 1001):',
        '    h, o = ileri(t)',
        '    d = 2 * (o - u) / len(t)',
        '    dh = np.outer(d, p[2])',
        '    dh *= 1 - h * h',
        '    g = [dh.T @ t, dh.sum(0), h.T @ d,',
        '         d.sum(keepdims=True)]',
        '    for i in range(4):',
        '        adam(i, g[i], e)',
        '    kv = kayip(td, ud)',
        '    if kv < en_iyi:',
        '        en_iyi, sayac = kv, 0',
        '        en_iyi_e = e',
        '        sakla = [a.copy() for a in p]',
        '    else:',
        '        sayac += 1',
        '        if sayac >= {sabir:t}:',
        '            break',
        'p = sakla',
        'print(en_iyi_e, e, en_iyi)',
      ],
      isaret: {
        ag: [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 22, 23, 24, 25],
        iniyor: [40, 41, 42, 43, 44, 45, 46, 47, 48, 49],
        sabir: [50, 51, 52, 53, 54, 55, 56, 57],
        devam: [56, 57],
        'devam-kacti': [56, 57],
        geri: [53, 58],
        ozet: [39, 50, 55, 56, 58],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import copy',
        'import torch',
        'from torch import nn',
        '',
        'T = lambda a: torch.tensor(',
        '    a, dtype=torch.float32)[:, None]',
        't, u = T(t), T(u)',
        'td, ud = T(td), T(ud)',
        '',
        'torch.manual_seed({tohum:t})',
        'ag = nn.Sequential(nn.Linear(1, 8),',
        '                   nn.Tanh(),',
        '                   nn.Linear(8, 1))',
        'for w in (ag[0].weight, ag[0].bias):',
        '    nn.init.uniform_(w, -2, 2)',
        'opt = torch.optim.Adam(',
        '    ag.parameters(), lr=0.05)',
        'mse = nn.MSELoss()',
        'en_iyi, sayac = float("inf"), 0',
        'for e in range(1, 1001):',
        '    opt.zero_grad()',
        '    mse(ag(t), u).backward()',
        '    opt.step()',
        '    with torch.no_grad():',
        '        kv = mse(ag(td), ud).item()',
        '    if kv < en_iyi:',
        '        en_iyi, sayac = kv, 0',
        '        en_iyi_e = e',
        '        sakla = copy.deepcopy(',
        '            ag.state_dict())',
        '    else:',
        '        sayac += 1',
        '        if sayac >= {sabir:t}:',
        '            break',
        'ag.load_state_dict(sakla)',
        'print(en_iyi_e, e, 100 * en_iyi)',
      ],
      isaret: {
        ag: [5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18],
        iniyor: [20, 21, 22, 23, 24, 25],
        sabir: [26, 27, 28, 29, 30, 31, 32, 33, 34],
        devam: [33, 34],
        'devam-kacti': [33, 34],
        geri: [29, 30, 35],
        ozet: [19, 26, 32, 35],
      },
    },
  },
});
