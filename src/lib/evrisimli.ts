import VERI from './evrisimli-veri.json';

// Evrişimli ağlar ünitesinin hesapları: evrişim, pooling, küçük ağın ileri yayılımı, alıcı alan ve transfer
// öğrenmede son katmanın eğitimi. Ağırlıklar scripts/evrisimli_egit.py ile PyTorch'ta eğitildi ve dört basamağa
// yuvarlandı. Hesaplar float64'tür; testler PyTorch'un float64 sonucuyla karşılaştırır.

export const N = VERI.n;

// Kanal, satır, sütun sırasıyla düz dizi: v[k * h * w + satir * w + sutun]. PyTorch'un bellek düzeniyle aynı.
export interface Tensor {
  c: number;
  h: number;
  w: number;
  v: number[];
}

export const tensor = (c: number, h: number, w: number, v: number[] = Array<number>(c * h * w).fill(0)): Tensor => ({ c, h, w, v });
export const deger = (t: Tensor, k: number, r: number, s: number) => t.v[k * t.h * t.w + r * t.w + s]!;
export const kanal = (t: Tensor, k: number): number[] => t.v.slice(k * t.h * t.w, (k + 1) * t.h * t.w);

// Base64'teki baytlar: her görüntü N × N bayt, 0-255. Ağın girdisi bayt bölü 255'tir.
export function baytlar(b64: string): number[] {
  const s = atob(b64);
  return Array.from({ length: s.length }, (_, i) => s.charCodeAt(i));
}
export const goruntuler = (b64: string, n = N): number[][] => {
  const b = baytlar(b64);
  return Array.from({ length: b.length / (n * n) }, (_, i) => b.slice(i * n * n, (i + 1) * n * n));
};
export const girdi = (bayt: readonly number[], n = N): Tensor => tensor(1, n, n, bayt.map((x) => x / 255));

// Evrişim katmanı: her çıktı kanalı, bütün girdi kanallarının k × k komşuluğuyla filtresinin çarpımlarının
// toplamı artı bias'tır. PyTorch'taki gibi çekirdek çevrilmez. Dolgu sıfırdır.
export interface Katman {
  w: readonly number[];
  b: readonly number[];
  cikis: number;
  k: number;
}
export function evrisim(x: Tensor, l: Katman, s = 1, p = 0): Tensor {
  const h = Math.floor((x.h + 2 * p - l.k) / s) + 1;
  const w = Math.floor((x.w + 2 * p - l.k) / s) + 1;
  const y = tensor(l.cikis, h, w);
  for (let o = 0; o < l.cikis; o++) {
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        let t = l.b[o]!;
        for (let i = 0; i < x.c; i++) {
          for (let a = 0; a < l.k; a++) {
            const rr = r * s + a - p;
            if (rr < 0 || rr >= x.h) continue;
            for (let b = 0; b < l.k; b++) {
              const cc = c * s + b - p;
              if (cc < 0 || cc >= x.w) continue;
              t += l.w[((o * x.c + i) * l.k + a) * l.k + b]! * x.v[(i * x.h + rr) * x.w + cc]!;
            }
          }
        }
        y.v[(o * h + r) * w + c] = t;
      }
    }
  }
  return y;
}

export const relu = (x: Tensor): Tensor => ({ ...x, v: x.v.map((z) => Math.max(0, z)) });

// Pooling: k × k pencere, stride k. max en büyüğünü, ort ortalamasını alır. Taşan kenar atılır.
export function havuzla(x: Tensor, k = 2, yontem: 'max' | 'ort' = 'max'): Tensor {
  const h = Math.floor(x.h / k);
  const w = Math.floor(x.w / k);
  const y = tensor(x.c, h, w);
  for (let o = 0; o < x.c; o++) {
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const p: number[] = [];
        for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) p.push(x.v[(o * x.h + r * k + a) * x.w + c * k + b]!);
        y.v[(o * h + r) * w + c] = yontem === 'max' ? Math.max(...p) : p.reduce((t, z) => t + z, 0) / p.length;
      }
    }
  }
  return y;
}

// Tam bağlı katman: w satır satır, cikis × giris.
export function tamBagli(x: readonly number[], w: readonly number[], b: readonly number[]): number[] {
  return b.map((bias, o) => x.reduce((t, z, i) => t + w[o * x.length + i]! * z, bias));
}

export function softmax(z: readonly number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((x) => Math.exp(x - m));
  const t = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / t);
}

// Küçük ağ: conv 3 × 3 × 8, ReLU, max pooling 2, conv 3 × 3 × 16, ReLU, tam bağlı 400 → 10.
const A = VERI.ana;
export const C1: Katman = { w: A['c1.weight'], b: A['c1.bias'], cikis: 8, k: 3 };
export const C2: Katman = { w: A['c2.weight'], b: A['c2.bias'], cikis: 16, k: 3 };
export const FC = { w: A['fc.weight'], b: A['fc.bias'] };

export interface Ileri {
  girdi: Tensor;
  c1: Tensor;
  r1: Tensor;
  p1: Tensor;
  c2: Tensor;
  r2: Tensor;
  skor: number[];
  olasilik: number[];
  tahmin: number;
}
export function ileri(x: Tensor): Ileri {
  const c1 = evrisim(x, C1);
  const r1 = relu(c1);
  const p1 = havuzla(r1);
  const c2 = evrisim(p1, C2);
  const r2 = relu(c2);
  const skor = tamBagli(r2.v, FC.w, FC.b);
  const olasilik = softmax(skor);
  return { girdi: x, c1, r1, p1, c2, r2, skor, olasilik, tahmin: olasilik.indexOf(Math.max(...olasilik)) };
}

// Donmuş özellikler: ikinci evrişimin ReLU çıktısı, 400 sayı. Transfer öğrenmede son katman bunun üstünde eğitilir.
export const ozellik = (x: Tensor): number[] => relu(evrisim(havuzla(relu(evrisim(x, C1))), C2)).v;

// Örnek rakamlar: her rakamdan 10 tane, rakam sırasıyla; deneme kümesinden.
export const ORNEKLER = goruntuler(VERI.ornekler);
export const ornek = (rakam: number, sira = 0) => ORNEKLER[rakam * 10 + sira]!;

// Bir görüntüyü sütun ya da satır yönünde kaydırır; boşalan yer sıfır olur.
export function kaydir(bayt: readonly number[], dx: number, dy: number, n = N): number[] {
  return Array.from({ length: n * n }, (_, i) => {
    const r = Math.floor(i / n) - dy;
    const c = (i % n) - dx;
    return r >= 0 && r < n && c >= 0 && c < n ? bayt[r * n + c]! : 0;
  });
}

// Alıcı alan: bir harita pikselinin girdide gördüğü karenin kenarı. Her katman alanı (k - 1) × atlama kadar
// büyütür; atlama, o katmana kadarki stride'ların çarpımıdır.
export function aliciAlan(katmanlar: readonly { k: number; s: number }[]): number[] {
  let alan = 1;
  let atlama = 1;
  return katmanlar.map(({ k, s }) => {
    alan += (k - 1) * atlama;
    atlama *= s;
    return alan;
  });
}
// Küçük ağın katmanları: conv1, pooling, conv2.
export const KUCUK_ALAN = aliciAlan([
  { k: 3, s: 1 },
  { k: 2, s: 2 },
  { k: 3, s: 1 },
]);

// Transfer öğrenme: donmuş özelliklerin üstünde çok sınıflı lojistik regresyon. Ağırlıklar sıfırdan başlar, her
// adımda bütün örneklerle ortalama çapraz entropinin gradyanı alınır. Rastgelelik yoktur; aynı girdi aynı sonucu
// verir ve PyTorch'taki aynı döngüyle birebir tutar.
export interface Kafa {
  w: number[];
  b: number[];
  kayip: number[];
}
export function kafaEgit(X: readonly (readonly number[])[], y: readonly number[], sinif: number, adim = 150, lr = 0.05): Kafa {
  const d = X[0]?.length ?? 0;
  const w = Array<number>(sinif * d).fill(0);
  const b = Array<number>(sinif).fill(0);
  const kayip: number[] = [];
  for (let t = 0; t < adim; t++) {
    const gw = Array<number>(sinif * d).fill(0);
    const gb = Array<number>(sinif).fill(0);
    let l = 0;
    X.forEach((x, n) => {
      const p = softmax(tamBagli(x, w, b));
      l -= Math.log(p[y[n]!]!);
      for (let o = 0; o < sinif; o++) {
        const g = (p[o]! - (o === y[n] ? 1 : 0)) / X.length;
        gb[o]! += g;
        for (let i = 0; i < d; i++) gw[o * d + i]! += g * x[i]!;
      }
    });
    kayip.push(l / X.length);
    for (let i = 0; i < w.length; i++) w[i]! -= lr * gw[i]!;
    for (let o = 0; o < sinif; o++) b[o]! -= lr * gb[o]!;
  }
  return { w, b, kayip };
}

export const kafaTahmin = (k: Kafa, x: readonly number[]) => {
  const s = tamBagli(x, k.w, k.b);
  return s.indexOf(Math.max(...s));
};
