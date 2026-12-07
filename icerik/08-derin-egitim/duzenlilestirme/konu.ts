import type { StatePatch, Step } from '@root101/cekirdek';
import { duzenlilestirmeTablosu, enIyiSira, turOf, US, USLER, type Tur, type Uyum } from '@/lib/duzenlilestirme.ts';
import { konuTanimla, type Uretim, type VeriTanimi } from '@/lib/konu.ts';
import { DOGRULAMA, DONDURMA, EKSEN, egriYamasi } from '@/lib/veri.ts';

// Tablolu veri tahtası: solda derece ve katsayı, sağda eğitim ve doğrulama günleri ile eğriler.
export const SAHNE: VeriTanimi = { ...EKSEN, xAdim: 10, tablo: true };

// Doğrulama hatası iki cezanın da inebildiği değerin, yani iki türün en iyi doğrulama hatalarından büyüğünün bu katını
// geçerse uyarı verilir: λ en iyisinden çok küçük ya da çok büyük. Eşik iki türde ortaktır; L1'in en iyisi L2'ninkinden
// çok küçük olduğu için, kendi en iyisiyle ölçülen L1 L2'nin en iyisine yakın hatalarda da uyarırdı.
export const UYARI_KATI = 3;

// Seçilen λ'nın sırası: k, USLER'in en yakın elemanına yuvarlanır.
const siraOf = (k: number) => Math.min(USLER.length - 1, Math.max(0, Math.round((k - US.min) / US.adim)));

const ceza = (tur: Tur, u: Uyum) => u.lambda * u.c.slice(1).reduce((t, c) => t + (tur === 'l1' ? Math.abs(c) : c * c), 0);

export function hesapla(g: Readonly<Record<string, number>>) {
  const tablo = duzenlilestirmeTablosu();
  const tur = turOf(g['tur']);
  const diger: Tur = tur === 'l1' ? 'l2' : 'l1';
  const sira = siraOf(g['k'] ?? -1.5);
  const enIyi = enIyiSira(tablo[tur]);
  const ortak = Math.max(...(['l1', 'l2'] as const).map((t) => tablo[t][enIyiSira(tablo[t])]!.dogrulama));
  return {
    tur,
    diger,
    sira,
    secili: tablo[tur][sira]!,
    oteki: tablo[diger][sira]!,
    sifir: tablo.sifir,
    enIyiSira: enIyi,
    enIyi: tablo[tur][enIyi]!,
    ceza: ceza(tur, tablo[tur][sira]!),
    esik: UYARI_KATI * ortak,
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const s = hesapla(girdi);
  const { secili, oteki, sifir, enIyi } = s;
  const kume = (on: string, k: { readonly x: readonly number[]; readonly y: readonly number[] }, renk: string): StatePatch =>
    Object.fromEntries(k.x.map((a, i) => [`nokta-${on}${i}`, { x: a, y: k.y[i] ?? 0, renk }]));
  // Tablonun satırları: derece k ve katsayı cₖ. L1'de tam sıfır olan katsayılar vurgulanır; kesişim hiç vurgulanmaz.
  const satirlar = (c: readonly number[], vurgula: boolean): StatePatch =>
    Object.fromEntries(c.map((v, k) => [`satir-${k}`, { i: k, x: k, y: v, vurgu: vurgula && k > 0 && v === 0 ? 1 : 0 }]));
  const l1 = s.tur === 'l1';
  const enKucuk = Math.min(...secili.c.slice(1).map(Math.abs));
  const deger = { lambda: secili.lambda, egitim: secili.egitim, dogrulama: secili.dogrulama };
  const hesap = {
    e0: sifir.egitim,
    v0: sifir.dogrulama,
    enBuyuk0: sifir.enBuyuk,
    lambda: secili.lambda,
    egitim: secili.egitim,
    dogrulama: secili.dogrulama,
    enBuyuk: secili.enBuyuk,
    enKucuk,
    sifir: secili.sifir,
    ceza: s.ceza,
    J: secili.egitim + s.ceza,
    digerE: oteki.egitim,
    digerV: oteki.dogrulama,
    digerSifir: oteki.sifir,
    enIyiL: enIyi.lambda,
    enIyiE: enIyi.egitim,
    enIyiV: enIyi.dogrulama,
    enIyiSifir: enIyi.sifir,
    sayi: USLER.length,
  };
  const steps: Step[] = [
    {
      id: 'veri',
      duration: 900,
      patch: {
        ...kume('', DONDURMA, 'murekkep'),
        ...kume('v', DOGRULAMA, 'gol'),
        'egri-sifir': egriYamasi(sifir.c, 'murekkep'),
        tablo: { sutun: '' },
        ...satirlar(sifir.c, false),
      },
    },
    { id: `ceza-${s.tur}`, duration: 900, patch: { 'egri-sifir': { opacity: 0.25 }, 'egri-s': egriYamasi(secili.c, 'rota'), ...satirlar(secili.c, false) } },
    { id: `katsayi-${s.tur}`, duration: 700, patch: { tablo: { sutun: 'y' }, ...satirlar(secili.c, l1) } },
    { id: `diger-${s.diger}`, duration: 900, patch: { tablo: { sutun: '' }, 'egri-d': egriYamasi(oteki.c, 'pirinc') } },
    {
      id: `tarama-${s.tur}`,
      duration: 900,
      patch: { 'egri-d': null, 'egri-sifir': null, 'egri-s': egriYamasi(enIyi.c, 'rota'), ...satirlar(enIyi.c, l1) },
    },
    { id: 'ozet', duration: 500 },
  ];
  // λ en iyisinden uzaksa doğrulama hatası büyür: küçükse eğri hala fazla kıvrılır, büyükse fazla düzleşir.
  const uzak = secili.dogrulama > s.esik;
  const uyari = uzak ? (s.sira < s.enIyiSira ? 'kucuk' : 'buyuk') : undefined;
  return { timeline: { initial: { deger, hesap }, steps }, ...(uyari ? { uyari } : {}) };
}

export default konuTanimla({
  unite: 'derin-egitim',
  slug: 'duzenlilestirme',
  sira: 6,
  sahne: { tur: 'veri', veri: SAHNE },
  onKosul: ['ornekten-ogrenmek/asiri-ogrenme', 'ornekten-ogrenmek/gradyan-inisi'],
  ilgili: ['derin-egitim/dropout', 'derin-egitim/erken-durdurma'],
  girdiler: [
    { id: 'tur', min: 1, max: 2, adim: 1, varsayilan: 2 },
    { id: 'k', min: US.min, max: US.max, adim: US.adim, varsayilan: -1.5 },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const s = hesapla(g);
      const tablo = duzenlilestirmeTablosu();
      const uyum = (u: Uyum) => [...u.c, u.egitim, u.dogrulama, u.sifir];
      return [s.sira, s.enIyiSira, s.ceza, ...uyum(tablo.sifir), ...tablo.l2.flatMap(uyum), ...tablo.l1.flatMap(uyum)];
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
        't = (x - 22) / 10',
        'X = np.vander(t, 8, increasing=True)',
        'n, lam = len(y), 10 ** {k}',
        '',
        '# L2: (XᵀX/n + λD) c = Xᵀy/n',
        'D = np.eye(8)',
        'D[0, 0] = 0  # kesişim ceza almaz',
        'c2 = np.linalg.solve(',
        '    X.T @ X / n + lam * D,',
        '    X.T @ y / n)',
        '',
        '# L1: koordinat inişi',
        'c1 = np.zeros(8)',
        'z = (X ** 2).mean(axis=0)',
        'for _ in range(100000):',
        '    eski = c1.copy()',
        '    c1[0] += (y - X @ c1).mean()',
        '    for k in range(1, 8):',
        '        r = y - X @ c1',
        '        rho = X[:, k] @ r / n \\',
        '            + z[k] * c1[k]',
        '        a = max(abs(rho) - lam / 2, 0)',
        '        c1[k] = a * np.sign(rho)',
        '        c1[k] /= z[k]',
        '        c1[k] += 0.0  # -0 yerine 0',
        '    if abs(c1 - eski).max() < 1e-12:',
        '        break',
        '',
        'xd = np.array([16, 25, 31])',
        'yd = np.array([30, 44, 52])',
        'Xd = np.vander((xd - 22) / 10, 8,',
        '               increasing=True)',
        'for c in (c2, c1):',
        '    print(np.round(c, 3))',
        '    print(np.mean((Xd @ c - yd) ** 2))',
      ],
      isaret: {
        veri: [3, 4, 5, 6, 7, 8],
        'ceza-l2': [9, 11, 12, 13, 14, 15, 16],
        'ceza-l1': [9, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31],
        'katsayi-l2': [14, 15, 16, 40],
        'katsayi-l1': [28, 29, 30, 31, 40],
        'diger-l1': [18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31],
        'diger-l2': [11, 12, 13, 14, 15, 16],
        'tarama-l2': [9, 39, 40, 41],
        'tarama-l1': [9, 39, 40, 41],
        ozet: [11, 18],
      },
    },
    kutuphane: {
      kutuphane: 'scikit-learn',
      satirlar: [
        'from sklearn.linear_model import \\',
        '    Ridge, Lasso',
        'from sklearn.preprocessing import \\',
        '    PolynomialFeatures',
        '',
        'T = PolynomialFeatures(',
        '    7, include_bias=False',
        ').fit_transform(t.reshape(-1, 1))',
        'lam = 10 ** {k}',
        '# sklearn cezayı başka ölçekler:',
        '# Ridge alpha = n · λ',
        '# Lasso alpha = λ / 2',
        'l2 = Ridge(alpha=8 * lam).fit(T, y)',
        'l1 = Lasso(alpha=lam / 2,',
        '           max_iter=100000,',
        '           tol=1e-10).fit(T, y)',
        'print(l2.intercept_, l2.coef_)',
        'print(l1.intercept_, l1.coef_)',
      ],
      isaret: {
        veri: [6, 7, 8],
        'ceza-l2': [9, 11, 13],
        'ceza-l1': [9, 12, 14, 15, 16],
        'katsayi-l2': [17],
        'katsayi-l1': [18],
        'diger-l1': [14, 15, 16, 18],
        'diger-l2': [13, 17],
        'tarama-l2': [9, 13],
        'tarama-l1': [9, 14],
        ozet: [10, 11, 12],
      },
    },
  },
});
