import { sigmoid } from './autoencoder.ts';

// Kısıtlı Boltzmann makinesi ve derin inanç ağının tarayıcıdaki hesabı. Ağırlıklar scripts/uretici_egit.py'de
// NumPy'da CD-1 ile eğitildi. W gizli × görünür boyutundadır ve satır satır düz listedir; b görünür, c gizli sapmadır.
// Rastgele sayılar dışarıdan bir fonksiyonla gelir: sitede tohumlu üreteç, testlerde NumPy'ın ürettiği liste.
export interface Rbm {
  readonly W: readonly number[];
  readonly b: readonly number[];
  readonly c: readonly number[];
}
export type Duzgun = () => number;

// p(h_j = 1 | v) = sigmoid(c_j + Σ_i W_ji v_i)
export function gizliOlasilik(m: Rbm, v: readonly number[]): number[] {
  const n = m.b.length;
  return m.c.map((cj, j) => {
    let t = cj;
    for (let i = 0; i < n; i++) t += m.W[j * n + i]! * v[i]!;
    return sigmoid(t);
  });
}

// p(v_i = 1 | h) = sigmoid(b_i + Σ_j W_ji h_j)
export function gorunurOlasilik(m: Rbm, h: readonly number[]): number[] {
  const n = m.b.length;
  return m.b.map((bi, i) => {
    let t = bi;
    for (let j = 0; j < h.length; j++) t += m.W[j * n + i]! * h[j]!;
    return sigmoid(t);
  });
}

// Her birim olasılığıyla 1 olur: düzgün sayı olasılıktan küçükse.
export const ornekle = (p: readonly number[], u: Duzgun) => p.map((pi) => (u() < pi ? 1 : 0));

// E(v, h) = −bᵀv − cᵀh − hᵀWv
export function enerji(m: Rbm, v: readonly number[], h: readonly number[]): number {
  const n = m.b.length;
  let e = 0;
  for (let i = 0; i < n; i++) e -= m.b[i]! * v[i]!;
  for (let j = 0; j < h.length; j++) {
    if (!h[j]) continue;
    let t = m.c[j]!;
    for (let i = 0; i < n; i++) t += m.W[j * n + i]! * v[i]!;
    e -= h[j]! * t;
  }
  return e;
}

// Serbest enerji: gizli birimler üstünden toplanmış hali, F(v) = −bᵀv − Σ_j log(1 + exp(c_j + W_j v)).
// Olasılığı yüksek görüntünün serbest enerjisi düşüktür.
export function serbestEnerji(m: Rbm, v: readonly number[]): number {
  const n = m.b.length;
  let f = 0;
  for (let i = 0; i < n; i++) f -= m.b[i]! * v[i]!;
  for (let j = 0; j < m.c.length; j++) {
    let t = m.c[j]!;
    for (let i = 0; i < n; i++) t += m.W[j * n + i]! * v[i]!;
    // log(1 + e^t), büyük t'de taşmasın diye.
    f -= t > 30 ? t : Math.log1p(Math.exp(t));
  }
  return f;
}

// Bir CD-1 adımı, tek örnekte: v0'dan gizli birimler örneklenir, onlardan görüntü yeniden kurulur ve yeniden
// örneklenir, sonra gizli olasılıklar yeniden hesaplanır. Ağırlık farkı iki dış çarpımın farkıdır:
// ΔW_ji = p(h_j | v0) v0_i − p(h_j | v1) v1_i. Sırasıyla önce gizli, sonra görünür birimler için düzgün sayı çekilir.
export function cd1(m: Rbm, v0: readonly number[], u: Duzgun) {
  const ph0 = gizliOlasilik(m, v0);
  const h0 = ornekle(ph0, u);
  const pv1 = gorunurOlasilik(m, h0);
  const v1 = ornekle(pv1, u);
  const ph1 = gizliOlasilik(m, v1);
  const n = v0.length;
  const dW = ph0.flatMap((p0, j) => Array.from({ length: n }, (_, i) => p0 * v0[i]! - ph1[j]! * v1[i]!));
  return { ph0, h0, pv1, v1, ph1, dW, db: v0.map((x, i) => x - v1[i]!), dc: ph0.map((p, j) => p - ph1[j]!) };
}

// Gibbs zinciri: v'den başlayıp adim kez h ~ p(h | v), v ~ p(v | h). sabit verilirse görünür katmanın son birimleri
// her adımda bu değerlere geri yazılır: derin inanç ağında etiket birimleri. Sonuçta son görüntü ve son adımın
// görünür olasılıkları döner; çizimde örnek yerine olasılıklar gösterilir, daha az kumludur.
export function gibbs(m: Rbm, v: readonly number[], adim: number, u: Duzgun, sabit?: readonly number[]) {
  let simdi = [...v];
  let pv = simdi;
  for (let k = 0; k < adim; k++) {
    const h = ornekle(gizliOlasilik(m, simdi), u);
    pv = gorunurOlasilik(m, h);
    simdi = ornekle(pv, u);
    if (sabit) simdi.splice(simdi.length - sabit.length, sabit.length, ...sabit);
  }
  return { v: simdi, pv };
}

export const ikili = (x: readonly number[]) => x.map((v) => (v >= 0.5 ? 1 : 0));

// Derin inanç ağının üretimi: üst RBM'in görünür katmanı ilk RBM'in 64 gizli birimi ve 10 etiket birimidir. Etiket
// sabitlenir, ilk RBM'in gizli birimleri rastgele başlar, üst RBM'de Gibbs zinciri döner; son adımın olasılıkları
// ilk RBM'in ağırlıklarıyla aşağı iner ve görüntü olur. Önce başlangıç birimleri, sonra zincir sayı çeker. anlar
// verilirse o adımlardaki görüntüler de döner.
export function dbnUret(alt: Rbm, ust: Rbm, rakam: number, adim: number, u: Duzgun, anlar: readonly number[] = []) {
  const gizli = alt.c.length;
  const etiket = Array.from({ length: 10 }, (_, k) => (k === rakam ? 1 : 0));
  const bas = Array.from({ length: gizli }, () => (u() < 0.5 ? 1 : 0));
  let z: { v: number[]; pv: number[] } = { v: [...bas, ...etiket], pv: [...bas, ...etiket] };
  const goruntuler: number[][] = [];
  for (let k = 1; k <= adim; k++) {
    z = gibbs(ust, z.v, 1, u, etiket);
    if (anlar.includes(k)) goruntuler.push(gorunurOlasilik(alt, z.pv.slice(0, gizli)));
  }
  const h = z.pv.slice(0, gizli);
  return { bas, h, anlar: goruntuler, goruntu: gorunurOlasilik(alt, h) };
}
