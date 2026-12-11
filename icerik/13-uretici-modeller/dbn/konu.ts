import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { gibbs, gorunurOlasilik, type Rbm } from '@/lib/boltzmann.ts';
import { tohumluUretec } from '@/lib/rastgele.ts';
import { DORTLU, rakamAdres, rakamIzgarasiAdres, resimYamasi, yazi } from '@/lib/uretici-sahnesi.ts';
import RBM from '@/lib/uretici-rbm.json';
import DBN from '@/lib/uretici-dbn.json';

// Derin inanç ağı: iki RBM üst üste. Alttaki önceki konunun RBM'idir, 256 piksel ile 64 gizli birim. Üstteki RBM'in
// görünür katmanı alttakinin 64 gizli birimi ve 10 etiket birimidir; alttaki eğitildikten sonra onun gizli birimleri
// üstünde eğitildi. Üretimde etiket sabitlenir, üst RBM'de Gibbs zinciri döner, son adımın olasılıkları alttaki RBM'in
// ağırlıklarıyla aşağı inip görüntü olur. Bütün rastgele sayılar tek tohumlu üreteçten gelir.
// Varsayılan: 3, tohum 1.
const VARSAYILAN = { rakam: 3, tohum: 1 } as const;
const { boy: BOY, sutun: SUTUN, orta: ORTA } = DORTLU;
const alt: Rbm = RBM;
const ust: Rbm = DBN;
export const ADIM = 100;
// Zincirden gösterilen adımlar.
export const ANLAR = [1, 2, 3, 5, 10, 20, 50, 100] as const;

// Etiketi sabitlenmiş zincir: başlangıç, gösterilen adımlardaki görüntüler ve son adımın gizli olasılıkları.
function uret1(rakam: number, tohum: number) {
  const u = tohumluUretec(tohum).sayi;
  const etiket = Array.from({ length: 10 }, (_, k) => (k === rakam ? 1 : 0));
  const bas = Array.from({ length: alt.c.length }, () => (u() < 0.5 ? 1 : 0));
  let v: number[] = [...bas, ...etiket];
  let pv: number[] = v;
  const anlar: number[][] = [];
  for (let k = 1; k <= ADIM; k++) {
    ({ v, pv } = gibbs(ust, v, 1, u, etiket));
    if ((ANLAR as readonly number[]).includes(k)) anlar.push(gorunurOlasilik(alt, pv.slice(0, alt.c.length)));
  }
  const h = pv.slice(0, alt.c.length);
  return { bas, h, anlar, goruntu: anlar[anlar.length - 1]! };
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const rakam = Math.min(9, Math.max(0, Math.round(g['rakam'] ?? VARSAYILAN.rakam)));
  const tohum = Math.min(9, Math.max(1, Math.round(g['tohum'] ?? VARSAYILAN.tohum)));
  return { rakam, tohum, ...uret1(rakam, tohum) };
}

// Aynı tohumla her etiketin ürettiği rakam; seçilen rakamınki sahnedekiyle aynıdır.
export const hepsi = (tohum: number) => Array.from({ length: 10 }, (_, d) => uret1(d, tohum).goruntu);

const kadranlar = (n: number, m: number) => ({ w: 224, h: Math.round((224 * (m * 17 - 1)) / (n * 17 - 1)) });

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { rakam: h.rakam, tohum: h.tohum };
  const hesap = { aktif: h.h.filter((p) => p > 0.5).length, adim: ADIM, parametre: alt.W.length + alt.b.length + alt.c.length + ust.W.length + ust.b.length + ust.c.length };
  const temizle = Object.fromEntries(
    ['izgara-etiket', 'yazi-etiket', 'izgara-baslangic', 'yazi-baslangic', 'izgara-gizli', 'yazi-gizli', 'resim-uretilen', 'yazi-uretilen', 'yazi-katman'].map((k) => [k, null]),
  );
  const zincir = kadranlar(4, 2);
  const tumu = kadranlar(5, 2);
  const steps: Step[] = [
    {
      id: 'etiket',
      duration: 900,
      patch: {
        'izgara-etiket': { x: SUTUN[0] + 1, y: DORTLU.resimY + 34, h: 22, n: 5, m: 2, mod: 'ikili', v: Array.from({ length: 10 }, (_, k) => (k === h.rakam ? 1 : 0)).join(','), sayi: '' },
        ...yazi('etiket', ORTA[0], DORTLU.baslikY, 'etiket'),
      },
    },
    {
      id: 'baslangic',
      duration: 1000,
      patch: {
        'izgara-baslangic': { x: SUTUN[1], y: DORTLU.resimY, h: BOY / 8, n: 8, m: 8, mod: 'ikili', v: h.bas.join(','), sayi: '' },
        ...yazi('baslangic', ORTA[1], DORTLU.baslikY, 'baslangic'),
      },
    },
    {
      id: 'zincir-ust',
      duration: 1200,
      patch: {
        'izgara-gizli': { x: SUTUN[2], y: DORTLU.resimY, h: BOY / 8, n: 8, m: 8, mod: 'gri', v: h.h.map((p) => p.toFixed(3)).join(','), sayi: '' },
        ...yazi('gizli', ORTA[2], DORTLU.baslikY, 'gizli'),
      },
    },
    { id: 'asagi', duration: 1100, patch: { ...resimYamasi('uretilen', SUTUN[3], DORTLU.resimY, BOY, rakamAdres(h.goruntu)), ...yazi('uretilen', ORTA[3], DORTLU.baslikY, 'uretilen') } },
    { id: 'egitim', duration: 1100, patch: yazi('katman', 280, DORTLU.altY, 'katman') },
    {
      id: 'zincir',
      duration: 1200,
      patch: {
        ...temizle,
        'resim-zincir': { x: 24, y: 112, ...zincir, src: rakamIzgarasiAdres(h.anlar, 4) },
        ...yazi('zincir', 136, 100, 'zincir'),
      },
    },
    {
      id: 'hepsi',
      duration: 1200,
      patch: { 'resim-hepsi': { x: 312, y: 112, ...tumu, src: rakamIzgarasiAdres(hepsi(h.tohum), 5) }, ...yazi('hepsi', 424, 100, 'hepsi') },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'uretici-modeller',
  slug: 'dbn',
  sira: 5,
  sahne: { tur: 'piksel' },
  onKosul: ['uretici-modeller/rbm'],
  ilgili: ['derin-egitim/baslangic-agirliklari', 'uretici-modeller/gan'],
  girdiler: [
    { id: 'rakam', min: 0, max: 9, adim: 1, varsayilan: VARSAYILAN.rakam },
    { id: 'tohum', min: 1, max: 9, adim: 1, varsayilan: VARSAYILAN.tohum },
  ],
  uret,
  defter: {
    // Defter: son adımın gizli olasılıklarının toplamı ve 1., 10. ve 100. adımın görüntülerinin piksel toplamı.
    hesapla: (g) => {
      const h = hesapla(g);
      const t = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
      return [t(h.h), t(h.anlar[0]!), t(h.anlar[4]!), t(h.goruntu)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'W1 = np.array(RBM_W).reshape(64, 256)',
        'b1 = np.array(RBM_B)',
        'W2 = np.array(DBN_W).reshape(64, 74)',
        'b2 = np.array(DBN_B)',
        'c2 = np.array(DBN_C)',
        'sig = lambda a: 1 / (1 + np.exp(-a))',
        'rand = rastgele({tohum:t})',
        'R = lambda n: np.array(rand(n))',
        '',
        'etiket = np.eye(10)[{rakam:t}]',
        'v = (R(64) < 0.5) * 1.0',
        'v = np.concatenate([v, etiket])',
        'for k in range(100):',
        '    ph = sig(c2 + W2 @ v)',
        '    h = (R(64) < ph) * 1.0',
        '    pv = sig(b2 + W2.T @ h)',
        '    v = (R(74) < pv) * 1.0',
        '    v[64:] = etiket',
        '',
        'x = sig(b1 + W1.T @ pv[:64])',
        'print(x.reshape(16, 16).round(1))',
      ],
      isaret: {
        etiket: [12],
        baslangic: [9, 10, 13, 14],
        'zincir-ust': [5, 6, 7, 15, 16, 17, 18, 19, 20],
        asagi: [3, 4, 22, 23],
        egitim: [3, 5],
        zincir: [15, 16, 17, 18, 19, 20],
        hepsi: [12],
        ozet: [20, 22],
      },
    },
    kutuphane: {
      kutuphane: 'scikit-learn',
      satirlar: [
        'import numpy as np',
        'from sklearn.neural_network import (',
        '    BernoulliRBM)',
        '',
        'def rbm(W, b, c):',
        '    m = BernoulliRBM(n_components=64)',
        '    W = np.array(W).reshape(64, -1)',
        '    m.components_ = W',
        '    m.intercept_visible_ = np.array(b)',
        '    m.intercept_hidden_ = np.array(c)',
        '    return m',
        'alt = rbm(RBM_W, RBM_B, RBM_C)',
        'ust = rbm(DBN_W, DBN_B, DBN_C)',
        'rs = np.random.RandomState({tohum:t})',
        'ust.random_state_ = rs',
        '',
        'etiket = np.eye(10)[{rakam:t}]',
        'v = rs.random_sample(64) < 0.5',
        'v = np.concatenate([v, etiket])[None]',
        'for k in range(100):',
        '    v = ust.gibbs(v) * 1.0',
        '    v[0, 64:] = etiket',
        'h = v[:, :64]',
        'z = h @ alt.components_',
        'z = z + alt.intercept_visible_',
        'x = 1 / (1 + np.exp(-z))',
        'print(x.reshape(16, 16).round(1))',
      ],
      isaret: {
        etiket: [17],
        baslangic: [18, 19],
        'zincir-ust': [13, 20, 21, 22],
        asagi: [12, 23, 24, 25, 26, 27],
        egitim: [5, 12, 13],
        zincir: [20, 21, 22],
        hepsi: [17],
        ozet: [12, 13],
      },
    },
  },
});
