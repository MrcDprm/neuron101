import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { sigmoid } from '@/lib/autoencoder.ts';
import { kucuk, kumeSay, MERKEZLER } from '@/lib/gan.ts';
import { tohumluUretec } from '@/lib/rastgele.ts';
import { sacilimAdres, yazi, type NoktaRengi, type Sacilim } from '@/lib/uretici-sahnesi.ts';
import DENGELI from '@/lib/uretici-duzlem-dengeli.json';
import DENGESIZ from '@/lib/uretici-duzlem-dengesiz.json';
import WGAN from '@/lib/uretici-duzlem-wgan.json';
import SONME from '@/lib/uretici-duzlem-sonme.json';

// GAN eğitiminin sorunları, düzlemde: gerçek veri çember üstündeki 8 küme. Aynı küçük üretici ve ayırıcı üç
// biçimde eğitildi: dengeli (her turda bir ayırıcı, bir üretici adımı), dengesiz (bir ayırıcı adımına beş üretici
// adımı) ve WGAN (gradyan cezalı eleştirmen, bir üretici adımına beş eleştirmen adımı). Her eğitimden 6 an
// kaydedildi. Gürültü ve gerçek noktalar tohumlu üreteçten gelir: önce 1000 z, sonra 400 gerçek nokta.
// Varsayılan: dengeli eğitim, son an; 8 kümenin 7'si yakalanır.
const VARSAYILAN = { yontem: 0, an: 5 } as const;
const EGITIMLER = [DENGELI, DENGESIZ, WGAN] as const;
export const ADIMLAR = DENGELI.anlar.map((a) => a.adim);
const ADET = 1000;
// Bir kümeye en az bu kadar nokta düşerse küme yakalanmış sayılır: noktaların yüzde 1'i.
const EN_AZ = 10;
const UZAY = { xMin: -3, xMax: 3, yMin: -3, yMax: 3 } as const;
const K = 48;

const Z = (() => {
  const r = tohumluUretec(99);
  const z = Array.from({ length: ADET }, () => [r.normal(), r.normal()]);
  const gercek = Array.from({ length: 400 }, (_, i) => {
    const [mx, my] = MERKEZLER[i % 8]!;
    return [mx + 0.02 * r.normal(), my + 0.02 * r.normal()];
  });
  return { z, gercek };
})();

// Bir eğitimin bir anında üretilen noktalar ve küme sayısı.
export function uretilen(yontem: number, an: number) {
  const a = EGITIMLER[yontem]!.anlar[an]!;
  const noktalar = Z.z.map((z) => kucuk(a.G, z));
  return { a, noktalar, ...kumeSay(noktalar, 0.2, EN_AZ) };
}

// Ayırıcının düzlemdeki puanı, K × K hücrede. Standart GAN'da olasılık; WGAN'da puan sınırsız, en küçüğü 0, en
// büyüğü 1 olacak biçimde ölçeklenir.
function zemin(yontem: number, an: number) {
  const D = EGITIMLER[yontem]!.anlar[an]!.D;
  const v: number[] = [];
  for (let r = 0; r < K; r++) {
    for (let c = 0; c < K; c++) {
      const x = UZAY.xMin + ((c + 0.5) / K) * (UZAY.xMax - UZAY.xMin);
      const y = UZAY.yMax - ((r + 0.5) / K) * (UZAY.yMax - UZAY.yMin);
      v.push(kucuk(D, [x, y])[0]!);
    }
  }
  if (yontem !== 2) return v.map(sigmoid);
  const [en, ek] = [Math.max(...v), Math.min(...v)];
  return v.map((d) => (d - ek) / Math.max(1e-9, en - ek));
}

function resim(n: number, noktalar: readonly (readonly number[])[], renk: NoktaRengi, gercek: boolean, z?: readonly number[]) {
  const s: Sacilim = {
    n,
    ...UZAY,
    eksen: true,
    zemin: z ? { k: K, v: z } : undefined,
    noktalar: [...(gercek ? Z.gercek.map(([x, y]) => ({ x: x!, y: y!, renk: 'soluk' as const })) : []), ...noktalar.map(([x, y]) => ({ x: x!, y: y!, renk }))],
  };
  return sacilimAdres(s);
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const yontem = Math.min(2, Math.max(0, Math.round(g['yontem'] ?? VARSAYILAN.yontem)));
  const an = Math.min(5, Math.max(0, Math.round(g['an'] ?? VARSAYILAN.an)));
  const u = uretilen(yontem, an);
  const D = EGITIMLER[yontem]!.anlar[an]!.D;
  const puan = u.noktalar.map((p) => kucuk(D, p)[0]!);
  return { yontem, an, ...u, puan };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { yontem: h.yontem, an: h.an };
  const ucu = [0, 1, 2].map((y) => uretilen(y, h.an));
  const zamanda = ADIMLAR.map((_, i) => uretilen(h.yontem, i));
  const hesap = {
    adim: ADIMLAR[h.an]!,
    uretici: EGITIMLER[h.yontem]!.ayar.uretici,
    kume: h.kume,
    oran: 100 * h.oran,
    kume0: ucu[0]!.kume,
    kume1: ucu[1]!.kume,
    kume2: ucu[2]!.kume,
    ...Object.fromEntries(zamanda.map((z, i) => [`k${i}`, z.kume])),
    doyan: SONME.doyan,
    doymayan: SONME.doymayan,
    sonmeD: SONME.D,
    sonmeAdim: SONME.adim,
    oranSonme: SONME.doymayan / SONME.doyan,
  };
  const BUYUK = { boy: 224, sol: 24, sag: 312, y: 52, baslik: 40, alt: 296 } as const;
  const buyuk = (ad: string, x: number, src: string) => ({ [`resim-${ad}`]: { x, y: BUYUK.y, w: BUYUK.boy, h: BUYUK.boy, src } });
  const ilkIki = ['resim-veri', 'yazi-veri', 'resim-uretilen', 'yazi-uretilen', 'yazi-kume'];
  const zamanIdleri = ADIMLAR.flatMap((_, i) => [`resim-z${i}`, `yazi-z${i}`, `yazi-zk${i}`]).concat('yazi-zaman');
  const ucIdleri = [0, 1, 2].flatMap((i) => [`resim-u${i}`, `yazi-u${i}`, `yazi-uk${i}`]);
  const sonmeIdleri = ['histogram-sonme', 'yazi-sonme', 'yazi-doyan', 'yazi-doymayan'];
  const sil = (idler: readonly string[]) => Object.fromEntries(idler.map((k) => [k, null]));
  const AD = ['dengeli', 'dengesiz', 'wgan'] as const;

  const steps: Step[] = [
    { id: 'veri', duration: 900, patch: { ...buyuk('veri', BUYUK.sol, resim(112, Z.gercek, 'murekkep', false)), ...yazi('veri', 136, BUYUK.baslik, 'veri') } },
    {
      id: 'uretilen',
      duration: 1100,
      patch: { ...buyuk('uretilen', BUYUK.sag, resim(112, h.noktalar, 'rota', true)), ...yazi('uretilen', 424, BUYUK.baslik, `uretilen${h.yontem}`), ...yazi('kume', 424, BUYUK.alt, 'kume') },
    },
    { id: 'ayirici', duration: 1100, patch: { ...buyuk('uretilen', BUYUK.sag, resim(112, h.noktalar, 'rota', true, zemin(h.yontem, h.an))), ...yazi('uretilen', 424, BUYUK.baslik, `puan${h.yontem}`) } },
    {
      id: 'zaman',
      duration: 1300,
      patch: {
        ...sil(ilkIki),
        ...Object.assign(
          {},
          ...zamanda.map((z, i) => ({
            [`resim-z${i}`]: { x: 20 + i * 88, y: 120, w: 80, h: 80, src: resim(80, z.noktalar, 'rota', true) },
            ...yazi(`z${i}`, 60 + i * 88, 108, String(ADIMLAR[i])),
            ...yazi(`zk${i}`, 60 + i * 88, 220, `zk${i}`),
          })),
        ),
        ...yazi('zaman', 280, 72, `zaman${h.yontem}`),
      },
    },
    {
      id: 'cokus',
      duration: 1300,
      patch: {
        ...sil(zamanIdleri),
        ...Object.assign(
          {},
          ...ucu.map((u, i) => ({
            [`resim-u${i}`]: { x: 24 + i * 176, y: 72, w: 160, h: 160, src: resim(112, u.noktalar, 'rota', true) },
            ...yazi(`u${i}`, 104 + i * 176, 60, AD[i]!),
            ...yazi(`uk${i}`, 104 + i * 176, 252, `uk${i}`),
          })),
        ),
      },
    },
    {
      id: 'sonme',
      duration: 1200,
      patch: {
        ...sil(ucIdleri),
        'histogram-sonme': { x: 80, y: 80, w: 400, h: 160, v: [SONME.doyan / SONME.doymayan, 1].map((v) => v.toFixed(5)).join(','), cizgi: '', cizgi2: '', esik: -1 },
        ...yazi('sonme', 280, 60, 'sonme'),
        ...yazi('doyan', 180, 264, 'doyan'),
        ...yazi('doymayan', 380, 264, 'doymayan'),
      },
    },
    {
      id: 'wgan',
      duration: 1300,
      patch: {
        ...sil(sonmeIdleri),
        ...buyuk('ayirici', BUYUK.sol, resim(112, ucu[0]!.noktalar, 'rota', false, zemin(0, h.an))),
        ...yazi('ayirici', 136, BUYUK.baslik, 'ayirici'),
        ...buyuk('elestirmen', BUYUK.sag, resim(112, ucu[2]!.noktalar, 'rota', false, zemin(2, h.an))),
        ...yazi('elestirmen', 424, BUYUK.baslik, 'elestirmen'),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'uretici-modeller',
  slug: 'gan-sorunlari',
  sira: 7,
  sahne: { tur: 'piksel' },
  onKosul: ['uretici-modeller/gan'],
  ilgili: ['uretici-modeller/vae', 'derin-egitim/adam'],
  girdiler: [
    { id: 'yontem', min: 0, max: 2, adim: 1, varsayilan: VARSAYILAN.yontem },
    { id: 'an', min: 0, max: 5, adim: 1, varsayilan: VARSAYILAN.an },
  ],
  uret,
  defter: {
    // Defter: yakalanan küme sayısı, kümelere yakın düşen noktaların payı, üretilen noktaların ortalaması ve
    // ayırıcının o noktalara verdiği ortalama puan.
    hesapla: (g) => {
      const h = hesapla(g);
      const ort = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;
      return [h.kume, h.oran, ort(h.noktalar.map((p) => p[0]!)), ort(h.noktalar.map((p) => p[1]!)), ort(h.puan)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'def katman(m, ad, x):',
        "    W = np.array(m[ad + '.weight'])",
        "    b = np.array(m[ad + '.bias'])",
        '    W = W.reshape(len(b), -1)',
        '    return x @ W.T + b',
        'sizinti = lambda a: np.where(',
        '    a > 0, a, 0.2 * a)',
        'def ag(m, x):',
        "    h = sizinti(katman(m, 'a', x))",
        "    h = sizinti(katman(m, 'b', h))",
        "    return katman(m, 'c', h)",
        '',
        'an = EGITIM[{yontem:t}][{an:t}]',
        'normal = normaller(99)',
        'z = np.array(normal(2000))',
        'x = ag(an["G"], z.reshape(-1, 2))',
        'a = np.arange(8) * np.pi / 4',
        'M = 2 * np.stack(',
        '    [np.cos(a), np.sin(a)], 1)',
        'd = np.linalg.norm(',
        '    x[:, None] - M, axis=2)',
        'yakin = d.min(1) < 0.2',
        'k = np.bincount(d.argmin(1)[yakin],',
        '    minlength=8)',
        'print((k >= 10).sum(), yakin.mean())',
        'puan = ag(an["D"], x)',
      ],
      isaret: {
        veri: [19, 20, 21],
        uretilen: [10, 11, 12, 13, 15, 16, 17, 18],
        ayirici: [28],
        zaman: [15],
        cokus: [22, 23, 24, 25, 26, 27],
        sonme: [28],
        wgan: [28],
        ozet: [27],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torch import nn',
        'bce = nn.BCEWithLogitsLoss()',
        '',
        'def ag(g, c):',
        '    return nn.Sequential(',
        '        nn.Linear(g, 32),',
        '        nn.LeakyReLU(0.2),',
        '        nn.Linear(32, 32),',
        '        nn.LeakyReLU(0.2),',
        '        nn.Linear(32, c))',
        'G, D = ag(2, 2), ag(2, 1)',
        'oG = torch.optim.Adam(',
        '    G.parameters(), 1e-3)',
        'oD = torch.optim.Adam(',
        '    D.parameters(), 1e-3)',
        'B = torch.ones(256, 1)',
        'for adim in range(2000):',
        '    x = torch.tensor(halka(256))',
        '    s = G(torch.randn(256, 2))',
        '    d1, d0 = D(x), D(s.detach())',
        '    kD = bce(d1, B)',
        '    kD += bce(d0, 0 * B)',
        '    oD.zero_grad()',
        '    kD.backward()',
        '    oD.step()',
        '    for _ in range({uretici:t}):',
        '        s = G(torch.randn(256, 2))',
        '        d = D(s)',
        '        kG = bce(d, B)',
        '        oG.zero_grad()',
        '        kG.backward()',
        '        oG.step()',
        'z = torch.randn(1000, 2)',
        'print(kume_say(G(z).detach()))',
      ],
      isaret: {
        veri: [19],
        uretilen: [12, 34, 35],
        ayirici: [21, 22, 23, 24, 25, 26],
        zaman: [18],
        cokus: [27, 28, 29, 30, 31, 32, 33],
        sonme: [29, 30],
        wgan: [21, 22, 23],
        ozet: [35],
      },
    },
  },
});
