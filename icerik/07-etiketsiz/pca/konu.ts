import type { StatePatch, Step } from '@root101/cekirdek';
import { EKSEN_DONDURMA } from '@/lib/etiketsiz-veri.ts';
import { esitMi, konuTanimla, type Alet, type Uretim } from '@/lib/konu.ts';
import { aciOf, egimOf, izdusum, pca, standartlastir, standarttanDeger, yondekiVaryans, yonOf, type Yon } from '@/lib/pca.ts';
import { DONDURMA, N, tabloAletleri, veriGirdileri, veriOf, xId, yId } from '@/lib/veri.ts';

const V = EKSEN_DONDURMA;
// Seçilen yönün tutamacı merkezden bu uzaklıkta durur: verinin çoğunun dışında, grafiğin içinde.
export const TUTAMAC = 2.5;

// p'den q'ya giden parça, q grafiğin dışındaysa grafiğin kenarında kesilir; parçanın yönü değişmez. p hep
// içeridedir: standart değerler √(m − 1)'i, yani 2,65'i aşmaz.
function kirp(p: readonly [number, number], q: readonly [number, number]): [number, number] {
  const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  let t = 1;
  if (q[0] > V.xMax) t = Math.min(t, (V.xMax - p[0]) / dx);
  if (q[0] < V.xMin) t = Math.min(t, (V.xMin - p[0]) / dx);
  if (q[1] > V.yMax) t = Math.min(t, (V.yMax - p[1]) / dy);
  if (q[1] < V.yMin) t = Math.min(t, (V.yMin - p[1]) / dy);
  return [p[0] + t * dx, p[1] + t * dy];
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const { x, y } = veriOf(g);
  const aci = Math.min(175, Math.max(0, g['aci'] ?? 0));
  const p = pca(x, y);
  const w = yonOf(aci);
  // Bir özelliğin bütün değerleri aynıysa standart sapması sıfırdır. İki özellik ilişkisizse iki özdeğer eşittir,
  // her yönde varyans aynıdır ve en iyi tek bir yön yoktur.
  const sabit = p.X.s <= 1e-12 || p.Y.s <= 1e-12;
  return {
    x,
    y,
    aci,
    w,
    // Seçilen yöndeki varyans ve her günün PC1 üzerindeki yeri.
    v: yondekiVaryans(p.X.z, p.Y.z, w),
    skor: izdusum(p.X.z, p.Y.z, p.e1),
    sabit,
    iliskisiz: !sabit && Math.abs(p.l1 - p.l2) < 1e-9,
    ...p,
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const [zx, zy] = [h.X.z, h.Y.z];
  const satirlar = (vurgu: number): StatePatch =>
    Object.fromEntries(h.x.map((a, i) => [`satir-${i}`, { i, x: a, y: h.y[i]!, vurgu: i === vurgu ? 1 : 0 }]));
  // Noktalar standart değerlerinde; yer verilirse oraya, örneğin PC1 üzerindeki izdüşümlerine taşınır.
  const noktalar = (renk: (i: number) => string, yer?: (i: number) => readonly [number, number]): StatePatch =>
    Object.fromEntries(
      zx.map((a, i) => {
        const [x, y] = yer ? yer(i) : [a, zy[i]!];
        return [`nokta-${i}`, { x, y, renk: renk(i) }];
      }),
    );
  // Merkezden geçen yön çizgisi; etiketi çizginin sağ ucunda, yöndeki varyansı yazar. Uçlar verinin dışında kalır.
  const dogru = (w: Yon, renk: string, etiket: string) => ({ w: egimOf(w), b: 0, renk, etiket });
  // Her noktadan yöne inen dik: izdüşüm çizgisi. w yoksa çizgiler silinir. Uç bir veride, örneğin bir gün iki
  // özellikte de ötekilerden çok uzaksa, dikin ayağı grafiğin dışına düşebilir; dik o zaman kenarda kesilir.
  const izler = (w: Yon | null, renk = 'murekkep'): StatePatch =>
    Object.fromEntries(
      zx.map((a, i) => {
        if (!w) return [`parca-iz${i}`, null];
        const s = a * w[0] + zy[i]! * w[1];
        const [x, y] = kirp([a, zy[i]!], [s * w[0], s * w[1]]);
        return [`parca-iz${i}`, { x0: a, y0: zy[i]!, x, y, renk, kesik: 1 }];
      }),
    );
  // Standart değerlerin sıfırından geçen iki soluk çizgi: merkez iki özelliğin ortalamasıdır, çizgiler çeyrekleri
  // ayırır.
  const merkez: StatePatch = {
    'parca-mx': { x0: V.xMin, y0: 0, x: V.xMax, y: 0, renk: 'soluk', kesik: 1 },
    'parca-my': { x0: 0, y0: V.yMin, x: 0, y: V.yMax, renk: 'soluk', kesik: 1 },
  };
  // Kovaryansa katkı: iki standart değer aynı işaretliyse çarpım pozitif, maviler; ters işaretliyse negatif, kırmızılar.
  const carpim = zx.map((a, i) => a * zy[i]!);
  const isaret = (i: number) => (carpim[i]! > 1e-12 ? 'gol' : carpim[i]! < -1e-12 ? 'rota' : 'murekkep');
  const pozitif = carpim.filter((c) => c > 1e-12).length;
  const negatif = carpim.filter((c) => c < -1e-12).length;
  // Kovaryans adımının metni günlerin işaretlerine göre: iki türden de gün var, yalnızca aynı işaretli, yalnızca ters
  // işaretli günler var, ya da hiçbir çarpım sıfırdan farklı değil. Sayısı sıfır olan türden metinde söz edilmez.
  const kovaryansAdimi = pozitif > 0 && negatif > 0 ? 'kovaryans' : pozitif > 0 ? 'kovaryans-ayni' : negatif > 0 ? 'kovaryans-ters' : 'kovaryans-sifir';
  const pc1 = dogru(h.e1, 'rota', 'pc1');
  const pc2 = dogru(h.e2, 'gol', 'pc2');

  const steps: Step[] = [
    { id: 'veri', duration: 700, patch: { tablo: { sutun: '' }, ...satirlar(-1) } },
    { id: 'standart', duration: 900, patch: { ...satirlar(0), ...merkez, ...noktalar((i) => (i === 0 ? 'pirinc' : 'murekkep')) } },
    { id: 'eksen', duration: 900, patch: { ...satirlar(-1), ...noktalar(() => 'murekkep'), 'cizgi-yon': dogru(h.w, 'murekkep', 'yon'), ...izler(h.w) } },
    { id: kovaryansAdimi, duration: 900, patch: { 'cizgi-yon': null, ...izler(null), ...noktalar(isaret) } },
    { id: 'pc1', duration: 1000, patch: { ...noktalar(() => 'murekkep'), 'cizgi-pc1': pc1, ...izler(h.e1, 'rota') } },
    { id: 'pc2', duration: 1000, patch: { 'cizgi-pc2': pc2, ...izler(h.e2, 'gol') } },
    {
      id: 'indirgeme',
      duration: 1200,
      patch: { 'cizgi-pc2': null, ...izler(null), ...noktalar(() => 'rota', (i) => [h.skor[i]! * h.e1[0], h.skor[i]! * h.e1[1]]) },
    },
    { id: 'ozet', duration: 700, patch: { ...noktalar(() => 'murekkep'), 'cizgi-pc2': pc2 } },
  ];

  const deger = {
    n: N,
    aci: h.aci,
    v: h.v,
    xOrt: h.X.ort,
    xS: h.X.s,
    yOrt: h.Y.ort,
    yS: h.Y.s,
    ilkX: h.x[0]!,
    ilkY: h.y[0]!,
    ilkZx: zx[0]!,
    ilkZy: zy[0]!,
    pozitif,
    negatif,
    a: h.C.a,
    kov: h.C.s,
    d: h.C.d,
    l1: h.l1,
    l2: h.l2,
    pc1Aci: aciOf(h.e1),
    pc2Aci: aciOf(h.e2),
    toplam: h.toplam,
    oran: h.oran,
    p1: 100 * h.oran,
    p2: 100 * (1 - h.oran),
    ilkS: h.skor[0]!,
  };
  return { timeline: { initial: { deger, hesap: {} }, steps }, ...(h.sabit ? { uyari: 'sabit' } : h.iliskisiz ? { uyari: 'iliskisiz' } : {}) };
}

// Noktalar standart değerleriyle çizilir. Sürüklenen noktanın yeni standart değerleri, öteki günler yerinde
// kalırken sıcaklığa ve satışa çevrilir; değerler girdinin adımına yuvarlanınca nokta en yakın tam sayıya oturur.
// Noktalar PC1'in üstüne indiğinde tutamaç görünmez.
const noktaAletleri: readonly Alet[] = DONDURMA.x.map((_, i) => ({
  id: `nokta-${i}`,
  girdiler: [xId(i), yId(i)],
  yon: 'xy' as const,
  yer: (g, frame) => {
    const e = frame[`nokta-${i}`];
    const { x, y } = veriOf(g);
    const [zx, zy] = [standartlastir(x).z[i]!, standartlastir(y).z[i]!];
    if (typeof e?.['x'] !== 'number' || typeof e['y'] !== 'number' || !esitMi(e['x'], zx) || !esitMi(e['y'], zy)) return null;
    return { x: zx, y: zy };
  },
  tasi: (n, g) => {
    const { x, y } = veriOf(g);
    return { [xId(i)]: standarttanDeger(x, i, n.x), [yId(i)]: standarttanDeger(y, i, n.y) };
  },
}));

// Seçilen yönün ucundaki halka: tutulup merkezin çevresinde döndürülür. Açı 5 derecelik adımlarla, 0 ile 175 arası;
// 180 derece 0 ile aynı doğrudur.
const aciAleti: Alet = {
  id: 'aci',
  girdiler: ['aci'],
  yon: 'xy',
  yer: (g, frame) => {
    if (!frame['cizgi-yon']) return null;
    const [wx, wy] = yonOf(g['aci'] ?? 0);
    return { x: TUTAMAC * wx, y: TUTAMAC * wy };
  },
  tasi: (n): Record<string, number> => {
    if (Math.hypot(n.x, n.y) < 1e-6) return {};
    const t = Math.round(aciOf([n.x, n.y]) / 5) * 5;
    return { aci: t >= 180 ? 0 : t };
  },
};

export default konuTanimla({
  unite: 'etiketsiz',
  slug: 'pca',
  sira: 6,
  sahne: { tur: 'veri', veri: EKSEN_DONDURMA },
  onKosul: ['matematik/ozdeger', 'ornekten-ogrenmek/veri'],
  ilgili: ['matematik/nokta-carpim', 'etiketsiz/etiketsiz-veri'],
  girdiler: [{ id: 'aci', min: 0, max: 175, adim: 5, varsayilan: 0 }, ...veriGirdileri()],
  aletler: [...tabloAletleri(EKSEN_DONDURMA), ...noktaAletleri, aciAleti],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.X.ort, h.X.s, h.Y.ort, h.Y.s, ...h.X.z, ...h.Y.z, h.C.a, h.C.s, h.C.d, h.l1, h.l2, ...h.e1, ...h.e2, h.v, h.oran, ...h.skor];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'import math',
        '',
        'gunler = [',
        '    ({x0:t}, {y0:t}), ({x1:t}, {y1:t}),',
        '    ({x2:t}, {y2:t}), ({x3:t}, {y3:t}),',
        '    ({x4:t}, {y4:t}), ({x5:t}, {y5:t}),',
        '    ({x6:t}, {y6:t}), ({x7:t}, {y7:t}),',
        ']',
        'm = len(gunler)',
        '',
        'def standart(v):',
        '    o = sum(v) / m',
        '    q = sum((a - o) ** 2 for a in v)',
        '    s = math.sqrt(q / m)',
        '    return [(a - o) / s if s else 0.0',
        '            for a in v]',
        '',
        'zx = standart([g[0] for g in gunler])',
        'zy = standart([g[1] for g in gunler])',
        '',
        't = math.radians({aci:t})',
        'w = (math.cos(t), math.sin(t))',
        'v = sum((x * w[0] + y * w[1]) ** 2',
        '        for x, y in zip(zx, zy)) / m',
        '',
        'a = sum(x * x for x in zx) / m',
        'd = sum(y * y for y in zy) / m',
        'c = sum(x * y for x, y',
        '        in zip(zx, zy)) / m',
        '',
        'orta = (a + d) / 2',
        'fark = math.hypot((a - d) / 2, c)',
        'l1, l2 = orta + fark, orta - fark',
        'e = (l1 - d, c) if c else (',
        '    (1, 0) if a >= d else (0, 1))',
        'b = math.hypot(*e)',
        'e = (e[0] / b, e[1] / b)',
        'e2 = (-e[1], e[0])',
        '',
        'skor = [x * e[0] + y * e[1]',
        '        for x, y in zip(zx, zy)]',
        'print(round(v, 2), round(l1, 2))',
        'print(round(l1 / (l1 + l2), 3))',
      ],
      isaret: {
        veri: [3, 4, 5, 6, 7, 8],
        standart: [11, 12, 13, 14, 15, 16, 18, 19],
        eksen: [21, 22, 23, 24, 42],
        kovaryans: [26, 27, 28, 29],
        'kovaryans-ayni': [26, 27, 28, 29],
        'kovaryans-ters': [26, 27, 28, 29],
        'kovaryans-sifir': [26, 27, 28, 29],
        pc1: [31, 32, 33, 34, 35, 36, 37],
        pc2: [33, 38],
        indirgeme: [40, 41, 43],
        ozet: [18, 19, 28, 33, 43],
      },
    },
    kutuphane: {
      kutuphane: 'scikit-learn',
      satirlar: [
        'from sklearn.preprocessing import (',
        '    StandardScaler)',
        'from sklearn.decomposition import PCA',
        '',
        'X = [[{x0:t}, {y0:t}], [{x1:t}, {y1:t}],',
        '     [{x2:t}, {y2:t}], [{x3:t}, {y3:t}],',
        '     [{x4:t}, {y4:t}], [{x5:t}, {y5:t}],',
        '     [{x6:t}, {y6:t}], [{x7:t}, {y7:t}]]',
        'Z = StandardScaler().fit_transform(X)',
        '',
        'pca = PCA(n_components=2).fit(Z)',
        'print(pca.explained_variance_ratio_)',
        'print(pca.components_)',
        '',
        'tek = PCA(n_components=1)',
        'skor = tek.fit_transform(Z)',
        'print(skor.ravel())',
      ],
      isaret: {
        veri: [5, 6, 7, 8],
        standart: [1, 2, 9],
        eksen: [11],
        kovaryans: [11],
        'kovaryans-ayni': [11],
        'kovaryans-ters': [11],
        'kovaryans-sifir': [11],
        pc1: [11, 13],
        pc2: [12, 13],
        indirgeme: [15, 16, 17],
        ozet: [9, 11, 12],
      },
    },
  },
});
