import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { ornek, sigmoid } from '@/lib/autoencoder.ts';
import { ayir, uret as uretici, Z } from '@/lib/gan.ts';
import { tohumluUretec } from '@/lib/rastgele.ts';
import { DORTLU, rakamAdres, rakamIzgarasiAdres, resimYamasi, yazi } from '@/lib/uretici-sahnesi.ts';
import GU from '@/lib/uretici-gan-uretici.json';
import GA from '@/lib/uretici-gan-ayirici.json';
import GANLAR from '@/lib/uretici-gan-anlar.json';

// GAN: üretici 8 sayılık gürültüden bir rakam üretir, ayırıcı bir rakamın gerçek mi üretilmiş mi olduğunu söyler.
// İkisi birlikte eğitilir: ayırıcı ayırmayı, üretici ayırıcıyı kandırmayı öğrenir. Sahnedeki üretici eğitimin son
// turlarında ağırlıkların hareketli ortalamasıdır; turlara göre örnekler ise ortalamasız üreticiden alındı. Gürültü
// tohumlu üreteçten gelir: önce sahnedeki z, sonra 16 yeni örneğin z'leri.
// Varsayılan: tohum 1, gerçek rakam 7.
const VARSAYILAN = { tohum: 1, rakam: 7 } as const;
const { boy: BOY, sutun: SUTUN, orta: ORTA } = DORTLU;
const P = 256;

const baytlar = (b64: string) => {
  const s = atob(b64);
  return Array.from({ length: s.length }, (_, i) => s.charCodeAt(i) / 255);
};
// Turlara göre örnekler: satır örnek, sütun tur; her turdan ilk 4 örnek.
export const ANLAR = GANLAR.anlar.map((a) => a.epok);
const AN_GORUNTU = (() => {
  const turlar = GANLAR.anlar.map((a) => baytlar(a.goruntu));
  return rakamIzgarasiAdres(
    Array.from({ length: 4 * turlar.length }, (_, k) => {
      const [r, c] = [Math.floor(k / turlar.length), k % turlar.length];
      return turlar[c]!.slice(r * P, (r + 1) * P);
    }),
    turlar.length,
  );
})();
// Kayıp eğrileri: ayırıcı ve üretici, ikisi aynı ölçekte.
const EN_BUYUK = Math.max(...GANLAR.egri.flat());
const EGRI_D = GANLAR.egri.map(([d]) => Number((d! / EN_BUYUK).toFixed(4)));
const EGRI_G = GANLAR.egri.map(([, g]) => Number((g! / EN_BUYUK).toFixed(4)));

export function hesapla(g: Readonly<Record<string, number>>) {
  const tohum = Math.min(9, Math.max(1, Math.round(g['tohum'] ?? VARSAYILAN.tohum)));
  const rakam = Math.min(9, Math.max(0, Math.round(g['rakam'] ?? VARSAYILAN.rakam)));
  const r = tohumluUretec(tohum);
  const z = Array.from({ length: Z }, () => r.normal());
  const x = uretici(GU.agirlik, z);
  const yeni = Array.from({ length: 16 }, () => uretici(GU.agirlik, Array.from({ length: Z }, () => r.normal())));
  const gercek = ornek(rakam);
  const dSahte = sigmoid(ayir(GA.agirlik, x));
  const dGercek = sigmoid(ayir(GA.agirlik, gercek));
  return { tohum, rakam, z, x, yeni, gercek, dSahte, dGercek, kayipD: -Math.log(dGercek) - Math.log(1 - dSahte), kayipG: -Math.log(dSahte) };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { tohum: h.tohum, rakam: h.rakam };
  const son = GANLAR.egri[GANLAR.egri.length - 1]!;
  const hesap = {
    z1: h.z[0]!,
    z2: h.z[1]!,
    z3: h.z[2]!,
    dSahte: h.dSahte,
    dGercek: h.dGercek,
    kayipD: h.kayipD,
    kayipG: h.kayipG,
    ortGercek: GA.gercek,
    ortSahte: GA.sahte,
    sonD: son[0]!,
    sonG: son[1]!,
    ilkG: GANLAR.egri[0]![1]!,
  };
  const enZ = Math.max(1e-9, ...h.z.map(Math.abs));
  const temizle = Object.fromEntries(
    ['izgara-z', 'yazi-z', 'resim-sahte', 'yazi-sahte', 'yazi-d-sahte', 'resim-gercek', 'yazi-gercek', 'yazi-d-gercek', 'yazi-kayip', 'resim-yeni', 'yazi-yeni'].map((k) => [k, null]),
  );
  const steps: Step[] = [
    {
      id: 'gurultu',
      duration: 900,
      patch: {
        'izgara-z': { x: SUTUN[0] + 4, y: DORTLU.resimY + 4, h: 26, n: 4, m: 2, mod: 'isi', v: h.z.map((v) => (v / enZ).toFixed(3)).join(','), sayi: '' },
        ...yazi('z', ORTA[0], DORTLU.baslikY, 'z'),
      },
    },
    { id: 'uretici', duration: 1100, patch: { ...resimYamasi('sahte', SUTUN[1], DORTLU.resimY, BOY, rakamAdres(h.x)), ...yazi('sahte', ORTA[1], DORTLU.baslikY, 'sahte') } },
    { id: 'ayirici-sahte', duration: 1000, patch: yazi('d-sahte', ORTA[1], DORTLU.hataY, 'dSahte') },
    {
      id: 'ayirici-gercek',
      duration: 1100,
      patch: { ...resimYamasi('gercek', SUTUN[2], DORTLU.resimY, BOY, rakamAdres(h.gercek)), ...yazi('gercek', ORTA[2], DORTLU.baslikY, 'gercek'), ...yazi('d-gercek', ORTA[2], DORTLU.hataY, 'dGercek') },
    },
    { id: 'kayip', duration: 1100, patch: yazi('kayip', 280, DORTLU.altY, 'kayip') },
    { id: 'ornekler', duration: 1100, patch: { ...resimYamasi('yeni', SUTUN[3], DORTLU.resimY, BOY, rakamIzgarasiAdres(h.yeni, 4)), ...yazi('yeni', ORTA[3], DORTLU.baslikY, 'yeni') } },
    {
      id: 'egri',
      duration: 1300,
      patch: {
        ...temizle,
        'histogram-kayip': { x: 24, y: 80, w: 224, h: 150, v: '', cizgi: EGRI_D.join(','), cizgi2: EGRI_G.join(','), esik: -1 },
        ...yazi('egri', 136, 64, 'egri'),
        ...yazi('egri-alt', 136, 252, 'egriAlt'),
      },
    },
    {
      id: 'turlar',
      duration: 1300,
      patch: { 'resim-turlar': { x: 312, y: 80, w: 224, h: Math.round((224 * 67) / 101), src: AN_GORUNTU }, ...yazi('turlar', 424, 64, 'turlar'), ...yazi('turlar-alt', 424, 252, 'turlarAlt') },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'uretici-modeller',
  slug: 'gan',
  sira: 6,
  sahne: { tur: 'piksel' },
  onKosul: ['uretici-modeller/vae', 'siniflandirma/lojistik-regresyon'],
  ilgili: ['uretici-modeller/gan-sorunlari', 'derin-egitim/adam'],
  girdiler: [
    { id: 'tohum', min: 1, max: 9, adim: 1, varsayilan: VARSAYILAN.tohum },
    { id: 'rakam', min: 0, max: 9, adim: 1, varsayilan: VARSAYILAN.rakam },
  ],
  uret,
  defter: {
    // Defter: ayırıcının iki kararı, iki kayıp, üretilen rakamın ve 16 yeni örneğin piksel toplamı.
    hesapla: (g) => {
      const h = hesapla(g);
      const t = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
      return [h.dSahte, h.dGercek, h.kayipD, h.kayipG, t(h.x), t(h.yeni.flat())];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'U, A = URETICI, AYIRICI',
        'def katman(m, ad, x):',
        "    W = np.array(m[ad + '.weight'])",
        "    b = np.array(m[ad + '.bias'])",
        '    W = W.reshape(len(b), -1)',
        '    return W @ x + b',
        'sig = lambda a: 1 / (1 + np.exp(-a))',
        'relu = lambda a: np.maximum(a, 0)',
        'def G(z):',
        "    h = relu(katman(U, 'a', z))",
        "    return sig(katman(U, 'b', h))",
        'def D(x):',
        "    h = katman(A, 'a', x)",
        '    h = np.where(h > 0, h, 0.2 * h)',
        "    return sig(katman(A, 'b', h)[0])",
        '',
        'normal = normaller({tohum:t})',
        'z = np.array(normal(8))',
        'x = G(z)',
        'xg = np.array(RAKAM[{rakam:t}]) / 255',
        'print(D(x), D(xg))',
        'kD = -np.log(D(xg)) - np.log(1 - D(x))',
        'kG = -np.log(D(x))',
        'print(kD, kG)',
        'Z = np.array(normal(16 * 8))',
        'Z = Z.reshape(16, 8)',
        'yeni = [G(z) for z in Z]',
      ],
      isaret: {
        gurultu: [19, 20],
        uretici: [3, 11, 12, 13, 21],
        'ayirici-sahte': [14, 15, 16, 17, 23],
        'ayirici-gercek': [22, 23],
        kayip: [24, 25, 26],
        ornekler: [27, 28, 29],
        egri: [24, 25],
        turlar: [11],
        ozet: [24, 25],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torch import nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'G = nn.ModuleDict({',
        "    'a': nn.Linear(8, 64),",
        "    'b': nn.Linear(64, 256)})",
        'D = nn.ModuleDict({',
        "    'a': nn.Linear(256, 64),",
        "    'b': nn.Linear(64, 1)})",
        'def yukle(m, A):',
        '    s = m.state_dict()',
        '    for k, v in A.items():',
        '        s[k].copy_(torch.tensor(v)',
        '            .view_as(s[k]))',
        'yukle(G, URETICI)',
        'yukle(D, AYIRICI)',
        'uret = lambda z: torch.sigmoid(',
        '    G.b(torch.relu(G.a(z))))',
        'ayir = lambda x: D.b(',
        '    nn.functional.leaky_relu(',
        '        D.a(x), 0.2))',
        '',
        'gercek = torch.tensor(RAKAM) / 255',
        'z = torch.randn(10, 8)',
        'bir = torch.ones(10, 1)',
        'sifir = torch.zeros(10, 1)',
        'bce = nn.BCEWithLogitsLoss()',
        'sahte = uret(z)',
        'kD = bce(ayir(gercek), bir)',
        'kD += bce(ayir(sahte.detach()), sifir)',
        'kG = bce(ayir(sahte), bir)',
        'print(kD.item(), kG.item())',
        'kG.backward()',
        'print(G.a.weight.grad.norm())',
      ],
      isaret: {
        gurultu: [25],
        uretici: [5, 6, 7, 18, 19, 29],
        'ayirici-sahte': [8, 9, 10, 20, 21, 22],
        'ayirici-gercek': [24, 30],
        kayip: [26, 27, 28, 30, 31, 32, 33],
        ornekler: [29],
        egri: [30, 31, 32],
        turlar: [34, 35],
        ozet: [31, 32, 34],
      },
    },
  },
});
