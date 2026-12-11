import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { hata, ornek } from '@/lib/autoencoder.ts';
import { cd1, gizliOlasilik, gorunurOlasilik, ikili, ornekle, serbestEnerji, type Rbm } from '@/lib/boltzmann.ts';
import { tohumluUretec } from '@/lib/rastgele.ts';
import { DORTLU, rakamAdres, rakamIzgarasiAdres, resimYamasi, yazi } from '@/lib/uretici-sahnesi.ts';
import RBM from '@/lib/uretici-rbm.json';

// Kısıtlı Boltzmann makinesi: 256 ikili görünür birim ve 64 ikili gizli birim, aralarında simetrik ağırlıklar.
// Model bir olasılık dağılımıdır; rakama benzeyen görüntülere düşük enerji, yani yüksek olasılık verir. Konu,
// bir rakamın gizli birimlerini, yeniden kurulmasını, bir CD-1 eğitim adımını, serbest enerjiyi, öğrenilen
// filtreleri ve gürültüden başlayan bir Gibbs zincirini gösterir. Rastgele sayılar tek bir tohumlu üreteçten bu
// sırayla çekilir: CD-1, enerji için gürültü görüntüsü, zincirin başlangıcı ve zincir.
// Varsayılan: 3, tohum 1. Zincir 50 adımda gürültüden bir rakama yerleşir.
const VARSAYILAN = { rakam: 3, tohum: 1 } as const;
const { boy: BOY, sutun: SUTUN, orta: ORTA } = DORTLU;
const GENIS = { boy: 224, sol: 24, sag: 312, y: 52, baslik: 40 } as const;
const m: Rbm = RBM;
// Zincirde gösterilen adımlar: 16 görüntü, 4 × 4.
export const ANLAR = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50] as const;

// Filtreler: her gizli birimin 256 ağırlığı, kendi en küçüğü ile en büyüğü arasına yayılarak.
const FILTRELER = rakamIzgarasiAdres(
  Array.from({ length: m.c.length }, (_, j) => {
    const w = m.W.slice(j * 256, (j + 1) * 256);
    const [a, b] = [Math.min(...w), Math.max(...w)];
    return w.map((v) => (v - a) / (b - a));
  }),
  8,
);

export function hesapla(g: Readonly<Record<string, number>>) {
  const rakam = Math.min(9, Math.max(0, Math.round(g['rakam'] ?? VARSAYILAN.rakam)));
  const tohum = Math.min(9, Math.max(1, Math.round(g['tohum'] ?? VARSAYILAN.tohum)));
  const u = tohumluUretec(tohum).sayi;
  const v0 = ikili(ornek(rakam));
  const ph = gizliOlasilik(m, v0);
  const pv = gorunurOlasilik(m, ph);
  const cd = cd1(m, v0, u);
  // Aynı sayıda mürekkepli piksel beklenen rastgele bir görüntü.
  const oran = v0.reduce<number>((t, v) => t + v, 0) / v0.length;
  const gurultu = v0.map(() => (u() < oran ? 1 : 0));
  // Gibbs zinciri: gürültüden başlar; her adımda gizli ve görünür birimler örneklenir. Gösterilen, görünür olasılıklardır.
  let v = v0.map(() => (u() < 0.5 ? 1 : 0));
  const zincir: number[][] = [v];
  for (let k = 1; k <= ANLAR[ANLAR.length - 1]!; k++) {
    const p = gorunurOlasilik(m, ornekle(gizliOlasilik(m, v), u));
    v = ornekle(p, u);
    if ((ANLAR as readonly number[]).includes(k)) zincir.push(p);
  }
  const normW = Math.sqrt(cd.dW.reduce((t, d) => t + d * d, 0));
  return { rakam, tohum, v0, ph, pv, cd, gurultu, zincir, normW, hata: hata(pv, v0), serbest: serbestEnerji(m, v0), serbestGurultu: serbestEnerji(m, gurultu) };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { rakam: h.rakam, tohum: h.tohum };
  const hesap = {
    aktif: h.ph.filter((p) => p > 0.5).length,
    hata: h.hata,
    degisen: h.cd.v1.reduce<number>((t, v, i) => t + Math.abs(v - h.v0[i]!), 0),
    normW: h.normW,
    serbest: h.serbest,
    serbestGurultu: h.serbestGurultu,
    ortHata: RBM.hata,
    ham: RBM.dogrulukHam * 100,
    ozellik: RBM.dogrulukOzellik * 100,
  };
  const temizle = Object.fromEntries(
    ['resim-girdi', 'yazi-girdi', 'izgara-gizli', 'yazi-gizli', 'resim-yeniden', 'yazi-yeniden', 'yazi-hata', 'resim-negatif', 'yazi-negatif', 'yazi-degisen', 'yazi-alt'].map((k) => [k, null]),
  );
  const steps: Step[] = [
    { id: 'girdi', duration: 800, patch: { ...resimYamasi('girdi', SUTUN[0], DORTLU.resimY, BOY, rakamAdres(h.v0)), ...yazi('girdi', ORTA[0], DORTLU.baslikY, 'girdi') } },
    {
      id: 'gizli',
      duration: 1100,
      patch: {
        'izgara-gizli': { x: SUTUN[1], y: DORTLU.resimY, h: BOY / 8, n: 8, m: 8, mod: 'gri', v: h.ph.map((p) => p.toFixed(3)).join(','), sayi: '' },
        ...yazi('gizli', ORTA[1], DORTLU.baslikY, 'gizli'),
      },
    },
    {
      id: 'yeniden',
      duration: 1100,
      patch: { ...resimYamasi('yeniden', SUTUN[2], DORTLU.resimY, BOY, rakamAdres(h.pv)), ...yazi('yeniden', ORTA[2], DORTLU.baslikY, 'yeniden'), ...yazi('hata', ORTA[2], DORTLU.hataY, 'hata') },
    },
    {
      id: 'cd',
      duration: 1200,
      patch: {
        ...resimYamasi('negatif', SUTUN[3], DORTLU.resimY, BOY, rakamAdres(h.cd.v1)),
        ...yazi('negatif', ORTA[3], DORTLU.baslikY, 'negatif'),
        ...yazi('degisen', ORTA[3], DORTLU.hataY, 'degisen'),
        ...yazi('alt', 280, DORTLU.altY, 'cd'),
      },
    },
    { id: 'enerji', duration: 1100, patch: yazi('alt', 280, DORTLU.altY, 'enerji') },
    {
      id: 'filtreler',
      duration: 1200,
      patch: { ...temizle, ...resimYamasi('filtreler', GENIS.sol, GENIS.y, GENIS.boy, FILTRELER), ...yazi('filtreler', GENIS.sol + GENIS.boy / 2, GENIS.baslik, 'filtreler') },
    },
    {
      id: 'gibbs',
      duration: 1300,
      patch: { ...resimYamasi('zincir', GENIS.sag, GENIS.y, GENIS.boy, rakamIzgarasiAdres(h.zincir, 4)), ...yazi('zincir', GENIS.sag + GENIS.boy / 2, GENIS.baslik, 'zincir') },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'uretici-modeller',
  slug: 'rbm',
  sira: 4,
  sahne: { tur: 'piksel' },
  onKosul: ['uretici-modeller/autoencoder', 'sinir-agi/rakam-tanima'],
  ilgili: ['uretici-modeller/dbn', 'uretici-modeller/vae'],
  girdiler: [
    { id: 'rakam', min: 0, max: 9, adim: 1, varsayilan: VARSAYILAN.rakam },
    { id: 'tohum', min: 1, max: 9, adim: 1, varsayilan: VARSAYILAN.tohum },
  ],
  uret,
  defter: {
    // Defter: gizli olasılıkların ve yeniden kurmanın toplamı, CD-1'in ağırlık farkının normu, iki serbest enerji ve
    // zincirin son görüntüsünün piksel toplamı.
    hesapla: (g) => {
      const h = hesapla(g);
      const t = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
      return [t(h.ph), t(h.pv), h.normW, h.serbest, h.serbestGurultu, t(h.zincir[h.zincir.length - 1]!)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'W = np.array(RBM_W).reshape(64, 256)',
        'b = np.array(RBM_B)',
        'c = np.array(RBM_C)',
        'sig = lambda a: 1 / (1 + np.exp(-a))',
        'rand = rastgele({tohum:t})',
        'R = lambda n: np.array(rand(n))',
        '',
        'x = np.array(RAKAM[{rakam:t}]) / 255',
        'v0 = (x >= 0.5) * 1.0',
        'ph0 = sig(c + W @ v0)',
        'pv = sig(b + W.T @ ph0)',
        'print(((pv - v0) ** 2).mean())',
        '',
        'h0 = (R(64) < ph0) * 1.0',
        'pv1 = sig(b + W.T @ h0)',
        'v1 = (R(256) < pv1) * 1.0',
        'ph1 = sig(c + W @ v1)',
        'dW = np.outer(ph0, v0)',
        'dW -= np.outer(ph1, v1)',
        'print(np.sqrt((dW ** 2).sum()))',
        '',
        'def F(v):',
        '    t = np.logaddexp(0, c + W @ v)',
        '    return -b @ v - t.sum()',
        'g = (R(256) < v0.mean()) * 1.0',
        'print(F(v0), F(g))',
        '',
        'v = (R(256) < 0.5) * 1.0',
        'for k in range(50):',
        '    h = (R(64) < sig(c + W @ v)) * 1.0',
        '    pv = sig(b + W.T @ h)',
        '    v = (R(256) < pv) * 1.0',
      ],
      isaret: {
        girdi: [10, 11],
        gizli: [3, 5, 6, 12],
        yeniden: [13, 14],
        cd: [7, 8, 16, 17, 18, 19, 20, 21, 22],
        enerji: [24, 25, 26, 27, 28],
        filtreler: [3],
        gibbs: [30, 31, 32, 33, 34],
        ozet: [12, 20, 21],
      },
    },
    kutuphane: {
      kutuphane: 'scikit-learn',
      satirlar: [
        'import numpy as np',
        'from sklearn.neural_network import (',
        '    BernoulliRBM)',
        '',
        'rbm = BernoulliRBM(n_components=64,',
        '    learning_rate=0.05, batch_size=1)',
        'rbm.components_ = np.array(',
        '    RBM_W).reshape(64, 256)',
        'rbm.intercept_hidden_ = np.array(',
        '    RBM_C)',
        'rbm.intercept_visible_ = np.array(',
        '    RBM_B)',
        'rs = np.random.RandomState({tohum:t})',
        'rbm.random_state_ = rs',
        '',
        'x = np.array(RAKAM[{rakam:t}]) / 255',
        'v0 = (x >= 0.5)[None] * 1.0',
        'ph = rbm.transform(v0)',
        'print(ph.round(2))',
        'print(rbm._free_energy(v0))',
        '',
        'v = rs.random_sample((1, 256)) < 0.5',
        'for k in range(50):',
        '    v = rbm.gibbs(v)',
        '',
        '# kalıcı CD, CD-1 değil',
        'rbm.partial_fit(v0)',
      ],
      isaret: {
        girdi: [16, 17],
        gizli: [18, 19],
        yeniden: [18],
        cd: [26, 27],
        enerji: [20],
        filtreler: [7, 8],
        gibbs: [22, 23, 24],
        ozet: [5, 6],
      },
    },
  },
});
