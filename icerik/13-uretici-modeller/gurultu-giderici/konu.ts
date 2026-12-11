import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { coz, gurultu, hata, kodla, ornek } from '@/lib/autoencoder.ts';
import { tohumluUretec } from '@/lib/rastgele.ts';
import { DORTLU, rakamAdres, resimYamasi, yazi } from '@/lib/uretici-sahnesi.ts';
import AE16 from '@/lib/uretici-ae16.json';
import DAE from '@/lib/uretici-dae.json';

// Gürültü giderici autoencoder: girdiye gürültü eklenir, hedef temiz rakamdır. Aynı yapıdaki iki model, darboğazı
// 16 olan düz autoencoder ile gürültüyle eğitilmiş olanı, aynı gürültülü rakamı kurar. Gürültü iki türlüdür: Gauss
// gürültüsü her piksele normal bir sayı ekler, maske gürültüsü pikselleri rastgele siler.
// Varsayılan: 4, Gauss, düzey 0,5. Bu düzeyde düz model gürültüyü de kurmaya çalışır; giderici temiz bir 4 verir.
const VARSAYILAN = { rakam: 4, tur: 0, duzey: 0.5, tohum: 1 } as const;
const { boy: BOY, sutun: SUTUN, orta: ORTA } = DORTLU;
type Tablo = Readonly<Record<string, { gurultulu: number; duz: number; giderici: number }>>;
const TABLO: Tablo = DAE.tablo;

export function hesapla(g: Readonly<Record<string, number>>) {
  const rakam = Math.min(9, Math.max(0, Math.round(g['rakam'] ?? VARSAYILAN.rakam)));
  const tur = (g['tur'] ?? VARSAYILAN.tur) >= 0.5 ? 1 : 0;
  // Düzey 0,1, 0,3 ya da 0,5: deneme ortalamaları bu üç düzeyde ölçüldü.
  const duzey = [0.1, 0.3, 0.5].reduce((a, b) => (Math.abs(b - (g['duzey'] ?? VARSAYILAN.duzey)) < Math.abs(a - (g['duzey'] ?? VARSAYILAN.duzey)) ? b : a));
  const tohum = Math.min(9, Math.max(1, Math.round(g['tohum'] ?? VARSAYILAN.tohum)));
  const x = ornek(rakam);
  const xg = gurultu(x, tur, duzey, tohumluUretec(tohum));
  const duz = coz(AE16.agirlik, kodla(AE16.agirlik, xg));
  const giderici = coz(DAE.agirlik, kodla(DAE.agirlik, xg));
  const ort = TABLO[`${tur}-${duzey}`]!;
  return { rakam, tur, duzey, tohum, x, xg, duz, giderici, ort, hataGurultu: hata(xg, x), hataDuz: hata(duz, x), hataGiderici: hata(giderici, x) };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { rakam: h.rakam, tur: h.tur, duzey: h.duzey, tohum: h.tohum, yuzde: Math.round(h.duzey * 100) };
  const hesap = {
    hataGurultu: h.hataGurultu,
    hataDuz: h.hataDuz,
    hataGiderici: h.hataGiderici,
    ortGurultu: h.ort.gurultulu,
    ortDuz: h.ort.duz,
    ortGiderici: h.ort.giderici,
    kat: h.ort.duz / h.ort.giderici,
  };
  const goruntu = (ad: string, i: 0 | 1 | 2 | 3, v: readonly number[], etiket: string) => ({
    ...resimYamasi(ad, SUTUN[i], DORTLU.resimY, BOY, rakamAdres(v)),
    ...yazi(ad, ORTA[i], DORTLU.baslikY, etiket),
  });
  const steps: Step[] = [
    { id: 'temiz', duration: 800, patch: goruntu('temiz', 0, h.x, 'temiz') },
    { id: 'gurultu', duration: 1100, patch: { ...goruntu('gurultulu', 1, h.xg, h.tur === 0 ? 'gauss' : 'maske'), ...yazi('hata-1', ORTA[1], DORTLU.hataY, 'hataGurultu') } },
    { id: 'duz', duration: 1100, patch: { ...goruntu('duz', 2, h.duz, 'duz'), ...yazi('hata-2', ORTA[2], DORTLU.hataY, 'hataDuz') } },
    { id: 'giderici', duration: 1100, patch: { ...goruntu('giderici', 3, h.giderici, 'giderici'), ...yazi('hata-3', ORTA[3], DORTLU.hataY, 'hataGiderici') } },
    { id: 'egitim', duration: 1000, patch: yazi('hedef', ORTA[0], DORTLU.hataY, 'hedef') },
    { id: 'ortalama', duration: 1000, patch: yazi('ortalama', 280, DORTLU.altY, 'ortalama') },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'uretici-modeller',
  slug: 'gurultu-giderici',
  sira: 2,
  sahne: { tur: 'piksel' },
  onKosul: ['uretici-modeller/autoencoder'],
  ilgili: ['derin-egitim/dropout', 'uretici-modeller/vae'],
  girdiler: [
    { id: 'rakam', min: 0, max: 9, adim: 1, varsayilan: VARSAYILAN.rakam },
    { id: 'tur', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.tur },
    { id: 'duzey', min: 0.1, max: 0.5, adim: 0.2, varsayilan: VARSAYILAN.duzey },
    { id: 'tohum', min: 1, max: 9, adim: 1, varsayilan: VARSAYILAN.tohum },
  ],
  uret,
  defter: {
    // Defter: üç hata ve gidericinin çıktısının piksel toplamı.
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.hataGurultu, h.hataDuz, h.hataGiderici, h.giderici.reduce((t, v) => t + v, 0)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'def katman(A, ad, x):',
        "    W = np.array(A[ad + '.weight'])",
        "    b = np.array(A[ad + '.bias'])",
        '    W = W.reshape(len(b), -1)',
        '    return W @ x + b',
        'relu = lambda v: np.maximum(v, 0)',
        'def ae(A, x):',
        "    h = relu(katman(A, 'kod1', x))",
        "    kod = katman(A, 'kod2', h)",
        "    g = relu(katman(A, 'coz1', kod))",
        "    z = katman(A, 'coz2', g)",
        '    return 1 / (1 + np.exp(-z))',
        '',
        'x = np.array(RAKAM[{rakam:t}]) / 255',
        'xg = np.array(gurultu({rakam:t},',
        '    {tur:t}, {duzey}, {tohum:t}))',
        'mse = lambda a: ((a - x) ** 2).mean()',
        'print(mse(xg))',
        'print(mse(ae(DUZ, xg)))',
        'print(mse(ae(GIDERICI, xg)))',
      ],
      isaret: {
        temiz: [16],
        gurultu: [17, 18, 20],
        duz: [3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 21],
        giderici: [22],
        egitim: [19],
        ortalama: [19],
        ozet: [21, 22],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn.functional as F',
        'from torch import nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'def yukle(A):',
        '    m = nn.ModuleDict({',
        "        'kod1': nn.Linear(256, 32),",
        "        'kod2': nn.Linear(32, 16),",
        "        'coz1': nn.Linear(16, 32),",
        "        'coz2': nn.Linear(32, 256)})",
        '    s = m.state_dict()',
        '    for k, v in A.items():',
        '        s[k].copy_(torch.tensor(v)',
        '            .view_as(s[k]))',
        '    return m',
        'def ae(m, x):',
        '    h = F.relu(m.kod1(x))',
        '    g = F.relu(m.coz1(m.kod2(h)))',
        '    return torch.sigmoid(m.coz2(g))',
        '',
        'x = torch.tensor(RAKAM[{rakam:t}]) / 255',
        'xg = torch.tensor(gurultu({rakam:t},',
        '    {tur:t}, {duzey}, {tohum:t}))',
        'duz, gid = yukle(DUZ), yukle(GIDERICI)',
        'with torch.no_grad():',
        '    for m in (duz, gid):',
        '        y = ae(m, xg)',
        '        print(F.mse_loss(y, x).item())',
        '        print(F.binary_cross_entropy(',
        '            y, x).item())',
      ],
      isaret: {
        temiz: [22],
        gurultu: [23, 24],
        duz: [6, 7, 8, 9, 10, 11, 17, 18, 19, 20, 25, 28, 29],
        giderici: [25, 27, 28, 29],
        egitim: [30, 31],
        ortalama: [29],
        ozet: [25],
      },
    },
  },
});
