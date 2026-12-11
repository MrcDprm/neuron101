import type { Uretec } from './rastgele.ts';
import VERI from './uretici-veri.json';

// Autoencoder, gürültü giderici autoencoder ve varyasyonel autoencoder'ın tarayıcıdaki hesabı. Ağırlıklar
// scripts/uretici_egit.py'de PyTorch'la eğitildi; burada yalnızca ileri yayılım yapılır. Ağırlıklar PyTorch'un
// state_dict adlarıyla, satır satır düz listedir: Linear(n, m)'nin weight'i m satır, n sütundur.
export type Agirlik = Readonly<Record<string, readonly number[]>>;

export const N = VERI.n;
export const P = N * N;

// Sahnedeki örnek rakamlar deneme kümesinden: her rakamdan on tane, sırası rakam * 10 + sıra.
function baytlar(b64: string): number[] {
  const s = atob(b64);
  return Array.from({ length: s.length }, (_, i) => s.charCodeAt(i));
}
const ORNEK_BAYT = baytlar(VERI.ornekler);
export const ornekBayt = (rakam: number, sira = 0): number[] => ORNEK_BAYT.slice((rakam * 10 + sira) * P, (rakam * 10 + sira + 1) * P);
export const ornek = (rakam: number, sira = 0): number[] => ornekBayt(rakam, sira).map((b) => b / 255);

export const al = (a: Agirlik, ad: string): readonly number[] => {
  const v = a[ad];
  if (!v) throw new Error(`Ağırlık yok: ${ad}`);
  return v;
};

// y = W x + b; W düz listede satır satır.
export function dogrusal(W: readonly number[], b: readonly number[], x: readonly number[]): number[] {
  const n = x.length;
  return b.map((bo, o) => {
    let t = 0;
    for (let i = 0; i < n; i++) t += W[o * n + i]! * x[i]!;
    return t + bo;
  });
}
const katman = (a: Agirlik, ad: string, x: readonly number[]) => dogrusal(al(a, `${ad}.weight`), al(a, `${ad}.bias`), x);

export const relu = (x: readonly number[]) => x.map((v) => Math.max(0, v));
export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

// Kodlayıcı: 256 → 32 ReLU → d; çözücü: d → 32 ReLU → 256 sigmoid. Darboğaz doğrusaldır.
export const kodla = (a: Agirlik, x: readonly number[]) => katman(a, 'kod2', relu(katman(a, 'kod1', x)));
export const coz = (a: Agirlik, z: readonly number[]) => katman(a, 'coz2', relu(katman(a, 'coz1', z))).map(sigmoid);

// Ortalama kare hata: piksel başına.
export function hata(a: readonly number[], b: readonly number[]): number {
  let t = 0;
  for (let i = 0; i < a.length; i++) t += (a[i]! - b[i]!) ** 2;
  return t / a.length;
}

// PCA ile yeniden kurma: z = V (x − ort), x′ = Vᵀ z + ort. Bileşenler betikte eğitim kümesinden çıkarıldı, ilk k tanesi.
export const PCA = { ortalama: VERI.pcaOrtalama, bilesen: VERI.pcaBilesen } as const;
export function pcaKur(x: readonly number[], k: number): { z: number[]; cikti: number[] } {
  const fark = x.map((v, i) => v - PCA.ortalama[i]!);
  const z = Array.from({ length: k }, (_, j) => {
    let t = 0;
    for (let i = 0; i < P; i++) t += PCA.bilesen[j * P + i]! * fark[i]!;
    return t;
  });
  const cikti = PCA.ortalama.map((o, i) => {
    let t = o;
    for (let j = 0; j < k; j++) t += PCA.bilesen[j * P + i]! * z[j]!;
    return t;
  });
  return { z, cikti };
}

// Gürültü: tur 0 Gauss, x + düzey · n, 0 ile 1 arasına kırpılır; tur 1 maske, her piksel düzey olasılıkla sıfırlanır.
// Rastgele sayılar sırayla çekilir: Gauss'ta piksel başına bir normal sayı, maskede piksel başına bir düzgün sayı.
export function gurultu(x: readonly number[], tur: 0 | 1, duzey: number, r: Pick<Uretec, 'sayi' | 'normal'>): number[] {
  return tur === 0 ? x.map((v) => Math.min(1, Math.max(0, v + duzey * r.normal()))) : x.map((v) => (r.sayi() >= duzey ? v : 0));
}

// --- Varyasyonel autoencoder ---

// Kodlayıcı ortalama ve log varyans verir; çözücü autoencoder'ınkiyle aynı yapıdadır.
export function vaeKodla(a: Agirlik, x: readonly number[]): { mu: number[]; logvar: number[] } {
  const h = relu(katman(a, 'kod1', x));
  return { mu: katman(a, 'mu', h), logvar: katman(a, 'logvar', h) };
}

// Yeniden parametreleme: z = mu + sigma · epsilon, sigma = exp(logvar / 2).
export const yenidenParametrele = (mu: readonly number[], logvar: readonly number[], eps: readonly number[]) => mu.map((m, i) => m + Math.exp(logvar[i]! / 2) * eps[i]!);

// Standart normale KL ıraksaması: −½ Σ (1 + logvar − mu² − exp(logvar)).
export const kl = (mu: readonly number[], logvar: readonly number[]) => -0.5 * mu.reduce((t, m, i) => t + 1 + logvar[i]! - m * m - Math.exp(logvar[i]!), 0);

// Yeniden kurma terimi: piksel başına ikili çapraz entropinin toplamı. PyTorch log'u −100'de keser; aynısı yapılır.
export function ikiliCaprazEntropi(p: readonly number[], x: readonly number[]): number {
  let t = 0;
  for (let i = 0; i < p.length; i++) t -= x[i]! * Math.max(-100, Math.log(p[i]!)) + (1 - x[i]!) * Math.max(-100, Math.log(1 - p[i]!));
  return t;
}

export const araDeger = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
