import type { StatePatch, Step } from '@root101/cekirdek';
import { DROPOUT_AG, dropoutIleri, maskeCek } from '@/lib/derin-ag.ts';
import { konuTanimla, type Uretim, yamaBirlestir } from '@/lib/konu.ts';
import { tohumluUretec } from '@/lib/rastgele.ts';

// Ağırlıkları sabit küçük bir ağda iki eğitim adımının dropout maskeleri ve çıkarım. Maskeler tohumla çekilir:
// önce birinci adımın iki katmanı, sonra ikinci adımınkiler. Kalan nöronlar 1 / (1 − p) ile çarpılır.
export function hesapla(g: Readonly<Record<string, number>>) {
  const p = g['p'] ?? 0.5;
  const r = tohumluUretec(Math.round(g['tohum'] ?? 2));
  const maskeler = [maskeCek(r, p), maskeCek(r, p), maskeCek(r, p), maskeCek(r, p)];
  return {
    p,
    maskeler,
    tam: dropoutIleri(p, null, null),
    bir: dropoutIleri(p, maskeler[0] ?? null, maskeler[1] ?? null),
    iki: dropoutIleri(p, maskeler[2] ?? null, maskeler[3] ?? null),
  };
}

const X = { girdi: 70, a: 210, b: 350, cikti: 490 } as const;
const GIZLI_Y = [60, 132, 204, 276];
const GIRDI_Y = [132, 204];
const CIKTI_Y = 168;
const D = [0, 1, 2, 3];

type Kenar = readonly [id: string, a: string, b: string, w: number];
const KENARLAR: readonly Kenar[] = [
  ...DROPOUT_AG.W1.flatMap((satir, i) => satir.map((w, j): Kenar => [`x${j + 1}a${i + 1}`, `x${j + 1}`, `a${i + 1}`, w])),
  ...DROPOUT_AG.W2.flatMap((satir, i) => satir.map((w, j): Kenar => [`a${j + 1}b${i + 1}`, `a${j + 1}`, `b${i + 1}`, w])),
  ...DROPOUT_AG.v.map((w, j): Kenar => [`b${j + 1}y`, `b${j + 1}`, 'y', w]),
];

const kapali = (m: readonly boolean[] | undefined) => (m ? m.filter((v) => !v).length : 0);

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const [m1 = [], m2 = [], n1 = [], n2 = []] = h.maskeler;
  const { tam, bir, iki } = h;
  const deger = { p: h.p, y: tam.y };
  const hesap = {
    p: h.p,
    olcek: tam.olcek,
    y: tam.y,
    y1: bir.y,
    y2: iki.y,
    d1: kapali(m1),
    d2: kapali(m2),
    e1: kapali(n1),
    e2: kapali(n2),
  };
  // Bir maskenin sahnesi: kapanan nöron soluk ve çarpılı, ona giren ve ondan çıkan bağlantılar soluk.
  const maskeli = (a: readonly boolean[] | null, b: readonly boolean[] | null): StatePatch => {
    const dusuk = (id: string) => (id.startsWith('a') ? a && !a[Number(id.slice(1)) - 1] : id.startsWith('b') ? b && !b[Number(id.slice(1)) - 1] : false);
    return Object.fromEntries([
      ...D.flatMap((i) => [
        [`dugum-a${i + 1}`, { dusuk: a && !a[i] ? 1 : 0 }],
        [`dugum-b${i + 1}`, { dusuk: b && !b[i] ? 1 : 0 }],
      ]),
      ...KENARLAR.map(([id, u, v]) => [`kenar-${id}`, { opacity: dusuk(u) || dusuk(v) ? 0.2 : 1 }]),
    ]);
  };
  const degerler = (h1: readonly (number | string)[], h2: readonly (number | string)[], y: number | string): StatePatch =>
    Object.fromEntries([
      ...D.flatMap((i) => [
        [`dugum-a${i + 1}`, { deger: h1[i] ?? '' }],
        [`dugum-b${i + 1}`, { deger: h2[i] ?? '' }],
      ]),
      ['dugum-y', { deger: y }],
    ]);
  const bos = D.map(() => '');
  const kurulum: StatePatch = Object.fromEntries([
    ...GIRDI_Y.map((y, j) => [`dugum-x${j + 1}`, { x: X.girdi, y, deger: DROPOUT_AG.x[j] ?? 0, ad: `x${j + 1}`, yer: 'sol', bicim: 'kisa' }]),
    ...D.flatMap((i) => [
      [`dugum-a${i + 1}`, { x: X.a, y: GIZLI_Y[i] ?? 0, deger: '', ad: '', yer: 'ust', bicim: 'kisa', dusuk: 0 }],
      [`dugum-b${i + 1}`, { x: X.b, y: GIZLI_Y[i] ?? 0, deger: '', ad: '', yer: 'ust', bicim: 'kisa', dusuk: 0 }],
    ]),
    ['dugum-y', { x: X.cikti, y: CIKTI_Y, deger: '', ad: 'yhat', yer: 'sag', bicim: 'kisa' }],
    ...KENARLAR.map(([id, a, b, w]) => [`kenar-${id}`, { a, b, w, etkin: 1, kutu: 0, opacity: 1 }]),
    ['yazi-gizli1', { x: X.a, y: 22, etiket: 'gizli1' }],
    ['yazi-gizli2', { x: X.b, y: 22, etiket: 'gizli2' }],
    ['yazi-alt', { x: 280, y: 326, etiket: 'tamAg' }],
  ]);
  const vurgu = (ids: readonly string[], v: number): StatePatch => Object.fromEntries(ids.map((id) => [`dugum-${id}`, { vurgu: v }]));
  const kalanA = D.filter((i) => m1[i]).map((i) => `a${i + 1}`);
  const tumu = [...D.map((i) => `a${i + 1}`), ...D.map((i) => `b${i + 1}`), 'y'];
  const steps: Step[] = [
    { id: 'ag', duration: 800, patch: yamaBirlestir(kurulum, degerler(tam.h1, tam.h2, tam.y), vurgu(['y'], 1)) },
    {
      id: 'maske',
      duration: 1000,
      patch: yamaBirlestir(maskeli(m1, m2), degerler(tam.h1, bos, ''), vurgu(['y'], 0), { 'yazi-alt': { etiket: 'olasilik' } }),
    },
    { id: 'olcek', duration: 900, patch: yamaBirlestir(degerler(bir.h1, bos, ''), vurgu(kalanA, 1), { 'yazi-alt': { etiket: 'olcek' } }) },
    { id: 'ileri', duration: 900, patch: yamaBirlestir(degerler(bir.h1, bir.h2, bir.y), vurgu(kalanA, 0), vurgu(['y'], 1)) },
    {
      id: 'ikinci-maske',
      duration: 1000,
      patch: yamaBirlestir(maskeli(n1, n2), degerler(iki.h1, iki.h2, iki.y), { 'yazi-alt': { etiket: 'ikinciMaske' } }),
    },
    { id: 'cikarim', duration: 900, patch: yamaBirlestir(maskeli(null, null), degerler(tam.h1, tam.h2, tam.y), { 'yazi-alt': { etiket: 'cikarim' } }) },
    { id: 'ozet', duration: 500, patch: vurgu(tumu, 0) },
  ];
  const katmanBos = [m1, m2, n1, n2].some((m) => m.length > 0 && m.every((v) => !v));
  const uyari = katmanBos ? 'katmanBos' : h.p === 0 ? 'hicKapanmaz' : undefined;
  return { timeline: { initial: { deger, hesap }, steps }, ...(uyari ? { uyari } : {}) };
}

export default konuTanimla({
  unite: 'derin-egitim',
  slug: 'dropout',
  sira: 7,
  sahne: { tur: 'ag' },
  onKosul: ['sinir-agi/ileri-yayilim', 'ornekten-ogrenmek/asiri-ogrenme'],
  ilgili: ['derin-egitim/duzenlilestirme', 'siniflandirma/topluluk'],
  girdiler: [
    { id: 'p', min: 0, max: 0.8, adim: 0.1, varsayilan: 0.5 },
    { id: 'tohum', min: 1, max: 20, adim: 1, varsayilan: 2 },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.tam.y, ...h.bir.h1, ...h.bir.h2, h.bir.y, ...h.iki.h1, ...h.iki.h2, h.iki.y];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'import random',
        '',
        'p, tohum = {p}, {tohum:t}',
        'x = [1.0, 0.5]',
        'W1 = [[0.6, 0.4], [-0.3, 0.9],',
        '      [0.8, -0.2], [0.5, 0.5]]',
        'b1 = [0.1, 0.2, 0.0, -0.1]',
        'W2 = [[0.5, -0.2, 0.4, 0.3],',
        '      [0.2, 0.6, -0.1, 0.5],',
        '      [-0.3, 0.4, 0.7, 0.2],',
        '      [0.4, 0.3, 0.2, -0.4]]',
        'b2 = [0.1, 0.0, 0.1, 0.2]',
        'v, c = [0.8, -0.5, 0.6, 0.7], 0.1',
        '',
        'def maske():',
        '    return [0.0 if random.random() < p',
        '            else 1 / (1 - p)',
        '            for _ in range(4)]',
        '',
        'def katman(W, b, h, m):',
        '    out = []',
        '    for r, bi, mi in zip(W, b, m):',
        '        z = sum(w * a for w, a',
        '                in zip(r, h)) + bi',
        '        out.append(max(z, 0.0) * mi)',
        '    return out',
        '',
        'def cikti(h):',
        '    return sum(a * b for a, b',
        '               in zip(v, h)) + c',
        '',
        'random.seed(tohum)',
        'for adim in range(2):',
        '    m1, m2 = maske(), maske()',
        '    h1 = katman(W1, b1, x, m1)',
        '    h2 = katman(W2, b2, h1, m2)',
        '    print("eğitim:", cikti(h2))',
        '',
        'acik = [1.0] * 4',
        't1 = katman(W1, b1, x, acik)',
        't2 = katman(W2, b2, t1, acik)',
        'print("çıkarım:", cikti(t2))',
      ],
      isaret: {
        ag: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
        maske: [15, 16, 17, 18, 32, 34],
        olcek: [17, 25, 35],
        ileri: [20, 21, 22, 23, 24, 25, 26, 36, 37],
        'ikinci-maske': [33, 34, 35, 36, 37],
        cikarim: [39, 40, 41, 42],
        ozet: [16, 17],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torch import nn, tensor',
        '# x, W1, b1, W2, b2, v, c: sabit ağ',
        '',
        'ag = nn.Sequential(',
        '    nn.Linear(2, 4), nn.ReLU(),',
        '    nn.Dropout({p}),',
        '    nn.Linear(4, 4), nn.ReLU(),',
        '    nn.Dropout({p}),',
        '    nn.Linear(4, 1))',
        'with torch.no_grad():',
        '    for k, W, b in ((0, W1, b1),',
        '                    (3, W2, b2),',
        '                    (6, [v], [c])):',
        '        ag[k].weight[:] = tensor(W)',
        '        ag[k].bias[:] = tensor(b)',
        '',
        'X = tensor([x])',
        'torch.manual_seed({tohum:t})',
        'ag.train()',
        'print(ag(X), ag(X))',
        'ag.eval()',
        'print(ag(X))',
      ],
      isaret: {
        ag: [3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
        maske: [7, 9, 20],
        olcek: [7, 9],
        ileri: [21],
        'ikinci-maske': [21],
        cikarim: [22, 23],
        ozet: [7, 9, 20, 22],
      },
    },
  },
});
