import { ozdegerler } from './ozdeger.ts';

// Temel bileşen analizi, iki özellik için. Önce her özellik standartlaştırılır: ortalaması çıkarılır, standart
// sapmasına bölünür. Standart sapma scikit-learn'deki StandardScaler gibi n'ye bölünerek bulunur. Bir özelliğin bütün
// değerleri aynıysa standart sapması sıfırdır; o özelliğin standart değerleri 0 alınır, StandardScaler da öyle yapar.
// Sonra standart verinin kovaryans matrisi kurulur; özvektörleri temel bileşenlerin yönü, özdeğerleri o yönlerdeki
// varyanstır. Python defteri aynı işlemleri aynı sırayla yapar.

export type Yon = readonly [number, number];

export interface Standart {
  readonly ort: number;
  readonly s: number;
  readonly z: readonly number[];
}

export function standartlastir(v: readonly number[]): Standart {
  const m = v.length;
  const ort = v.reduce((t, a) => t + a, 0) / m;
  const s = Math.sqrt(v.reduce((t, a) => t + (a - ort) ** 2, 0) / m);
  return { ort, s, z: v.map((a) => (s > 1e-12 ? (a - ort) / s : 0)) };
}

// Kovaryans matrisi [[a, s], [s, d]], n'ye bölünerek. Standart değerlerin ortalaması sıfır olduğu için kovaryans
// çarpımların ortalamasıdır. Standart verinin kovaryansı iki özelliğin korelasyon katsayısına eşittir.
export function kovaryans(zx: readonly number[], zy: readonly number[]) {
  const m = zx.length;
  let [a, s, d] = [0, 0, 0];
  for (let i = 0; i < m; i++) {
    a += zx[i]! * zx[i]!;
    s += zx[i]! * zy[i]!;
    d += zy[i]! * zy[i]!;
  }
  return { a: a / m, s: s / m, d: d / m };
}

// Yatay eksenle açı derece cinsinden verilen birim yön, ve tersi. Bir doğrunun yönü ters çevrilince aynı doğru kalır;
// açı bu yüzden 0 ile 180 arasında tutulur.
export const yonOf = (aci: number): Yon => [Math.cos((aci * Math.PI) / 180), Math.sin((aci * Math.PI) / 180)];
export function aciOf(w: Yon): number {
  let t = (Math.atan2(w[1], w[0]) * 180) / Math.PI;
  if (t < 0) t += 180;
  return t >= 180 - 1e-9 ? t - 180 : t;
}

// Her noktanın bir yöndeki konumu: nokta çarpım. Noktanın yön üzerindeki izdüşümü bu konumdaki noktadır.
export const izdusum = (zx: readonly number[], zy: readonly number[], w: Yon) => zx.map((x, i) => x * w[0] + zy[i]! * w[1]);

// Bir yöndeki varyans: izdüşümlerin karelerinin ortalaması. Standart veri ortalanmış olduğu için izdüşümlerin
// ortalaması sıfırdır.
export const yondekiVaryans = (zx: readonly number[], zy: readonly number[], w: Yon) =>
  izdusum(zx, zy, w).reduce((t, p) => t + p * p, 0) / zx.length;

export function pca(x: readonly number[], y: readonly number[]) {
  const [X, Y] = [standartlastir(x), standartlastir(y)];
  const C = kovaryans(X.z, Y.z);
  const o = ozdegerler(C.a, C.s, C.d);
  const { l1, l2 } = o;
  // İki özdeğer eşitse her yön bir özvektördür ve varyans her yönde aynıdır; o zaman PC1 yatay eksen alınır.
  // Eşitlik bir payla denetlenir: kovaryansı tam sıfır olan veride hesap 1e-16 boyunda yuvarlama farkları bırakır,
  // yön bu farklara göre seçilirse PC1 bazen dikey eksene düşer.
  const esit = l1 - l2 < 1e-9;
  const e1: Yon = esit ? [1, 0] : o.e1;
  const e2: Yon = esit ? [0, 1] : o.e2;
  const toplam = l1 + l2;
  // Açıklanan varyans oranı. İki özelliğin ikisi de sabitse varyans yoktur; o zaman oran 1 alınır.
  const oran = toplam > 1e-12 ? l1 / toplam : 1;
  return { X, Y, C, l1, l2, e1, e2, toplam, oran };
}

// Sürükleme için standartlaştırmanın tersi: öteki değerler yerinde kalırken i. değerin standart değeri z olsun diye
// değerin ne olması gerektiği. Ötekilerin ortalaması o, ortalamadan farklarının kareleri toplamı Q ise değer o + t
// olur ve standart değeri z = c · t · √m / √(Q + c · t²), c = (m − 1) / m. Bunun çözümü
// t = z · √(Q / (c · (m − 1 − z²))). Tek bir değer ötekilerden ne kadar uzaklaşırsa uzaklaşsın standart değeri
// √(m − 1)'i aşmaz; z bu sınırın hemen içinde tutulur. Ötekilerin hepsi aynıysa Q sıfırdır ve her t aynı standart
// değeri verir; o zaman değer z birim kaydırılır.
export function standarttanDeger(v: readonly number[], i: number, z: number): number {
  const m = v.length;
  const oteki = v.filter((_, k) => k !== i);
  const o = oteki.reduce((t, a) => t + a, 0) / (m - 1);
  const Q = oteki.reduce((t, a) => t + (a - o) ** 2, 0);
  if (Q < 1e-12) return o + z;
  const c = (m - 1) / m;
  const sinir = Math.sqrt(m - 1) * 0.999;
  const zz = Math.min(sinir, Math.max(-sinir, z));
  return o + zz * Math.sqrt(Q / (c * (m - 1 - zz * zz)));
}

// Merkezden geçen, w yönündeki doğrunun eğimi: sahne doğruyu y = eğim · x biçiminde çizer. Dikey doğrunun eğimi
// sonsuzdur; onun yerine çok büyük bir sayı verilir, doğru yine dikey görünür ve sayılar sonlu kalır.
export const egimOf = (w: Yon): number => (Math.abs(w[0]) < 1e-9 ? (w[1] < 0 ? -1e9 : 1e9) : w[1] / w[0]);
