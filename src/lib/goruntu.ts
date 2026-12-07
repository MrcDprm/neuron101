import VERI from './goruntu-veri.json';

// 9. ünitenin hesapları. Görüntü, satır satır dizilmiş sayılardır: v[satır * n + sütun]. n genişlik, m yükseklik.
// Hesaplar OpenCV'nin sonucunu verecek biçimde yazılmıştır; testler yerelde OpenCV'den alınan sayılarla karşılaştırır.
// Evrişim, türev, yumuşatma ve döndürme 8 bitlik değil float64 görüntüde yapılır, OpenCV'nin CV_64F yolu gibi;
// ekrana çizerken sonuç yuvarlanıp 0 ile 255 arasına kırpılır. Canny, Otsu, eşitleme, medyan, morfoloji ve bölge
// büyütme 8 bitlik görüntüde, OpenCV'nin tamsayı hesabıyla birebir aynıdır.

export interface Resim {
  readonly n: number;
  readonly m: number;
  readonly v: readonly number[];
}

export const N = VERI.n;
export const RENKLI: readonly number[] = VERI.renkli;
export const GRI: Resim = { n: N, m: N, v: VERI.gri };
export const IKILI: Resim = { n: N, m: N, v: VERI.ikili.map((b) => b * 255) };

// Yarımları çifte yuvarlama: 2,5 → 2, 3,5 → 4. OpenCV'nin cvRound'u ve NumPy'ın round'u böyle yuvarlar.
export function yuvarla(x: number): number {
  const r = Math.round(x);
  return Math.abs(x - Math.trunc(x)) === 0.5 ? 2 * Math.round(x / 2) : r;
}
export const bayt = (x: number) => Math.min(255, Math.max(0, yuvarla(x)));
export const bayta = (r: Resim): Resim => ({ ...r, v: r.v.map(bayt) });

export const kanal = (rgb: readonly number[], k: 0 | 1 | 2): Resim => ({ n: N, m: N, v: Array.from({ length: N * N }, (_, i) => rgb[3 * i + k]!) });

// OpenCV'nin RGB'den griye 8 bitlik formülü: 15 bitlik tamsayı katsayılar, toplamları tam 2^15.
export const GRI_KATSAYI = [9798, 19235, 3735] as const;
export const griyeCevir = (r: number, g: number, b: number) => (r * GRI_KATSAYI[0] + g * GRI_KATSAYI[1] + b * GRI_KATSAYI[2] + (1 << 14)) >> 15;

// Bir bölgenin pikselleri: büyüteçte gösterilen k × k komşuluk. Görüntünün dışına taşan hücre -1'dir.
export function bolge(r: Resim, satir: number, sutun: number, k: number): number[] {
  const y = Math.floor(k / 2);
  const out: number[] = [];
  for (let i = -y; i <= y; i++) for (let j = -y; j <= y; j++) {
    const [a, b] = [satir + i, sutun + j];
    out.push(a >= 0 && a < r.m && b >= 0 && b < r.n ? r.v[a * r.n + b]! : -1);
  }
  return out;
}

// --- Örnekleme ve niceleme ---

// Her adım pikselden birini almak; OpenCV'nin INTER_NEAREST küçültmesi tam bölünen ölçekte bunu yapar.
export function seyrelt(r: Resim, adim: number): Resim {
  const [n, m] = [Math.floor(r.n / adim), Math.floor(r.m / adim)];
  return { n, m, v: Array.from({ length: n * m }, (_, i) => r.v[Math.floor(i / n) * adim * r.n + (i % n) * adim]!) };
}

// Küçük görüntüyü her pikseli adım × adım bloğa yayarak büyütmek.
export function blokla(r: Resim, adim: number): Resim {
  const [n, m] = [r.n * adim, r.m * adim];
  return { n, m, v: Array.from({ length: n * m }, (_, i) => r.v[Math.floor(Math.floor(i / n) / adim) * r.n + Math.floor((i % n) / adim)]!) };
}

// bit bitlik niceleme: 2^bit düzey, düzeyler 0 ile 255 arasına eşit aralıkla yayılır.
export function nicele(r: Resim, bit: number): Resim {
  const q = 2 ** (8 - bit);
  const L = 2 ** bit;
  return { ...r, v: r.v.map((x) => yuvarla((Math.floor(x / q) * 255) / (L - 1))) };
}

// --- Renk uzayları: OpenCV'nin 8 bitlik HSV'si. Ton 0 ile 180 arasındadır, bir bayta sığsın diye. ---

const HSV_KAYMA = 12;
const sdiv = (i: number) => (i === 0 ? 0 : yuvarla((255 << HSV_KAYMA) / i));
const hdiv = (i: number) => (i === 0 ? 0 : yuvarla((180 << HSV_KAYMA) / (6 * i)));

export function rgbHsv(r: number, g: number, b: number): [number, number, number] {
  const v = Math.max(r, g, b);
  const vmin = Math.min(r, g, b);
  const fark = v - vmin;
  const s = (fark * sdiv(v) + (1 << (HSV_KAYMA - 1))) >> HSV_KAYMA;
  let h = v === r ? g - b : v === g ? b - r + 2 * fark : r - g + 4 * fark;
  h = (h * hdiv(fark) + (1 << (HSV_KAYMA - 1))) >> HSV_KAYMA;
  if (h < 0) h += 180;
  return [h, s, v];
}

// OpenCV'nin HSV'den RGB'ye 8 bitlik dönüşümü: hesap float32'dir ve sonuç yuvarlanmaz, kırpılır. OpenCV 5 burada
// vektör komutlarıyla çarpıp toplar; çarpıp toplama tek adımda, tek yuvarlamayla yapılır. Bu yüzden on binde birkaç
// pikselde sonuç bir düzey farklı çıkabilir; test bunu bilerek 1 düzey tolerans tanır.
const f = Math.fround;
const carpTopla = (a: number, b: number, c: number) => f(a * b + c);
const SEKTOR = [[1, 3, 0], [1, 0, 2], [3, 0, 1], [0, 2, 1], [0, 1, 3], [2, 1, 0]] as const;
export function hsvRgb(h8: number, s8: number, v8: number): [number, number, number] {
  let h = f(h8 * f(6 / 180));
  const s = f(s8 * f(1 / 255));
  const v = f(v8 * f(1 / 255));
  let rgb: [number, number, number];
  if (s === 0) rgb = [v, v, v];
  else {
    while (h < 0) h = f(h + 6);
    while (h >= 6) h = f(h - 6);
    let sektor = Math.floor(h);
    h = f(h - sektor);
    if (sektor < 0 || sektor >= 6) [sektor, h] = [0, 0];
    const tab = [v, f(v * carpTopla(-s, 1, 1)), f(v * carpTopla(-s, h, 1)), f(v * carpTopla(-s, f(1 - h), 1))];
    const k = SEKTOR[sektor]!;
    // Sektör tablosu b, g, r sırasındadır.
    rgb = [tab[k[2]]!, tab[k[1]]!, tab[k[0]]!];
  }
  return rgb.map((c) => Math.min(255, Math.max(0, Math.trunc(f(c * 255))))) as [number, number, number];
}

// Bütün görüntünün tonunu kaydırır: her piksel HSV'ye gider, ton kayar, RGB'ye döner.
export function tonKaydir(rgb: readonly number[], kayma: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < rgb.length; i += 3) {
    const [h, s, v] = rgbHsv(rgb[i]!, rgb[i + 1]!, rgb[i + 2]!);
    out.push(...hsvRgb((((h + kayma) % 180) + 180) % 180, s, v));
  }
  return out;
}

// --- Geometrik dönüşümler: OpenCV'nin getRotationMatrix2D ve warpAffine'i, sabit noktalı koordinatlarla. ---

export type Matris23 = readonly [number, number, number, number, number, number];

export function donmeMatrisi(cx: number, cy: number, aci: number, olcek: number): Matris23 {
  const a = (aci * Math.PI) / 180;
  const alfa = Math.cos(a) * olcek;
  const beta = Math.sin(a) * olcek;
  return [alfa, beta, (1 - alfa) * cx - beta * cy, -beta, alfa, beta * cx + (1 - alfa) * cy];
}

export function tersAfin(M: Matris23): Matris23 {
  let D = M[0] * M[4] - M[1] * M[3];
  D = D !== 0 ? 1 / D : 0;
  const [A11, A22, A12, A21] = [M[4] * D, M[0] * D, -M[1] * D, -M[3] * D];
  return [A11, A12, -A11 * M[2] - A12 * M[5], A21, A22, -A21 * M[2] - A22 * M[5]];
}

const AB_BITS = 10;
const AB_SCALE = 1 << AB_BITS;
const INTER_BITS = 5;
const INTER_TAB = 1 << INTER_BITS;

// Çıktının her pikseli için girdide bakılacak yer: ters eşleme. OpenCV koordinatı 1/1024 birimle tamsayıya çevirir;
// çift doğrusalda kesir 1/32 birime yuvarlanır. Dışarıda kalan komşu 0 sayılır. Hesap float64 görüntüdedir.
export function afinUygula(r: Resim, M: Matris23, yontem: 'yakin' | 'dogrusal'): Resim {
  const iM = tersAfin(M);
  const delta = yontem === 'yakin' ? AB_SCALE / 2 : AB_SCALE / INTER_TAB / 2;
  const deger = (a: number, b: number) => (a >= 0 && a < r.m && b >= 0 && b < r.n ? r.v[a * r.n + b]! : 0);
  const out: number[] = [];
  for (let y = 0; y < r.m; y++) {
    const X0 = yuvarla((iM[1] * y + iM[2]) * AB_SCALE) + delta;
    const Y0 = yuvarla((iM[4] * y + iM[5]) * AB_SCALE) + delta;
    for (let x = 0; x < r.n; x++) {
      const X = X0 + yuvarla(iM[0] * x * AB_SCALE);
      const Y = Y0 + yuvarla(iM[3] * x * AB_SCALE);
      if (yontem === 'yakin') out.push(deger(Y >> AB_BITS, X >> AB_BITS));
      else {
        const [Xi, Yi] = [X >> (AB_BITS - INTER_BITS), Y >> (AB_BITS - INTER_BITS)];
        const [sx, sy] = [Xi >> INTER_BITS, Yi >> INTER_BITS];
        const [tx, ty] = [(Xi & (INTER_TAB - 1)) / INTER_TAB, (Yi & (INTER_TAB - 1)) / INTER_TAB];
        out.push(
          deger(sy, sx) * (1 - ty) * (1 - tx) + deger(sy, sx + 1) * (1 - ty) * tx + deger(sy + 1, sx) * ty * (1 - tx) + deger(sy + 1, sx + 1) * ty * tx,
        );
      }
    }
  }
  return { ...r, v: out };
}

// --- Nokta işlemleri ve histogram ---

// Bir tabloyla her pikseli değiştirmek: OpenCV'nin LUT'u.
export const tabloUygula = (r: Resim, tablo: readonly number[]): Resim => ({ ...r, v: r.v.map((x) => tablo[x]!) });
export const negatifTablo = () => Array.from({ length: 256 }, (_, i) => 255 - i);
export const gamaTablo = (g: number) => Array.from({ length: 256 }, (_, i) => bayt(255 * (i / 255) ** g));
export const germeTablo = (a: number, b: number) => Array.from({ length: 256 }, (_, i) => bayt(((i - a) * 255) / Math.max(1, b - a)));

// Kontrastı düşürmek: her değer orta griye oran kadar yaklaşır.
export const soldur = (r: Resim, oran: number): Resim => ({ ...r, v: r.v.map((x) => bayt(128 + (x - 128) * oran)) });

export function histogram(r: Resim): number[] {
  const h = new Array<number>(256).fill(0);
  for (const x of r.v) h[x]!++;
  return h;
}

// OpenCV'nin equalizeHist'i: ilk dolu kutu 0'a gider, ölçek float32'dir.
export function esitlemeTablosu(r: Resim): number[] {
  const h = histogram(r);
  const lut = new Array<number>(256).fill(0);
  let i = 0;
  while (!h[i]) i++;
  const toplam = r.v.length;
  if (h[i] === toplam) return lut.fill(i);
  const olcek = f(255 / (toplam - h[i]!));
  let top = 0;
  for (lut[i++] = 0; i < 256; i++) {
    top += h[i]!;
    lut[i] = bayt(f(top * olcek));
  }
  return lut;
}

// --- Evrişim ve filtreler: float64 görüntüde, kenarda yansıtma, OpenCV'nin BORDER_REFLECT_101'i: ...c b | a b c ---

export const yansit = (i: number, n: number) => {
  if (n === 1) return 0;
  while (i < 0 || i >= n) i = i < 0 ? -i : 2 * n - 2 - i;
  return i;
};
const tekrarla = (i: number, n: number) => Math.min(n - 1, Math.max(0, i));

// OpenCV'nin filter2D'si: çekirdek çevrilmez, yani hesap aslında çapraz ilişkidir.
export function filtrele(r: Resim, cekirdek: readonly number[], k: number): Resim {
  const y = Math.floor(k / 2);
  const out: number[] = [];
  for (let a = 0; a < r.m; a++) for (let b = 0; b < r.n; b++) {
    let t = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) t += cekirdek[i * k + j]! * r.v[yansit(a + i - y, r.m) * r.n + yansit(b + j - y, r.n)]!;
    out.push(t);
  }
  return { ...r, v: out };
}

// Ayrılabilir filtre: önce satırlar, sonra sütunlar; Sobel ve Gauss böyle hesaplanır.
export function ayrilabilir(r: Resim, satir: readonly number[], sutun: readonly number[]): Resim {
  const [ks, kc] = [Math.floor(satir.length / 2), Math.floor(sutun.length / 2)];
  const ara = r.v.map((_, i) => {
    const [a, b] = [Math.floor(i / r.n), i % r.n];
    return satir.reduce((t, w, j) => t + w * r.v[a * r.n + yansit(b + j - ks, r.n)]!, 0);
  });
  return { ...r, v: ara.map((_, i) => {
    const [a, b] = [Math.floor(i / r.n), i % r.n];
    return sutun.reduce((t, w, j) => t + w * ara[yansit(a + j - kc, r.m) * r.n + b]!, 0);
  }) };
}

export const kutuFiltre = (r: Resim, k: number) => ayrilabilir(r, new Array<number>(k).fill(1 / k), new Array<number>(k).fill(1 / k));

// OpenCV'nin getGaussianKernel'i: σ verilmezse 9'a kadar olan boylarda sabit bir tablo kullanılır, ötesinde σ boydan
// türetilir; ağırlıklar toplamı 1 olacak biçimde bölünür. 9'luk tablo OpenCV 5'te eklendi; OpenCV 4 bu boyda σ'yı
// boydan türetir.
const SABIT_GAUSS: Readonly<Record<number, readonly number[]>> = {
  1: [1],
  3: [0.25, 0.5, 0.25],
  5: [0.0625, 0.25, 0.375, 0.25, 0.0625],
  7: [0.03125, 0.109375, 0.21875, 0.28125, 0.21875, 0.109375, 0.03125],
  9: [4, 13, 30, 51, 60, 51, 30, 13, 4].map((w) => w / 256),
};
export function gaussCekirdegi(k: number, sigma = 0): number[] {
  if (sigma <= 0 && SABIT_GAUSS[k]) return [...SABIT_GAUSS[k]];
  const s = sigma > 0 ? sigma : 0.3 * ((k - 1) * 0.5 - 1) + 0.8;
  const ham = Array.from({ length: k }, (_, i) => Math.exp(-((i - (k - 1) / 2) ** 2) / (2 * s * s)));
  const t = ham.reduce((a, b) => a + b, 0);
  return ham.map((w) => w * (1 / t));
}
export const gaussFiltre = (r: Resim, k: number, sigma = 0) => ayrilabilir(r, gaussCekirdegi(k, sigma), gaussCekirdegi(k, sigma));

// Medyan: 8 bitlik görüntüde, kenarda en yakın pikselin tekrarıyla; OpenCV'nin medianBlur'u böyledir.
export function medyanFiltre(r: Resim, k: number): Resim {
  const y = Math.floor(k / 2);
  const out: number[] = [];
  for (let a = 0; a < r.m; a++) for (let b = 0; b < r.n; b++) {
    const p: number[] = [];
    for (let i = -y; i <= y; i++) for (let j = -y; j <= y; j++) p.push(r.v[tekrarla(a + i, r.m) * r.n + tekrarla(b + j, r.n)]!);
    p.sort((u, w) => u - w);
    out.push(p[(p.length - 1) / 2]!);
  }
  return { ...r, v: out };
}

// --- Gürültü: sitenin tohumlu üreteciyle ---

export function mulberry32(tohum: number): () => number {
  let s = tohum >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussGurultu(r: Resim, sigma: number, tohum: number): Resim {
  const sayi = mulberry32(tohum);
  const normal = () => {
    let u = 0;
    while (u === 0) u = sayi();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * sayi());
  };
  return { ...r, v: r.v.map((x) => bayt(x + sigma * normal())) };
}

export function tuzBiber(r: Resim, oran: number, tohum: number): Resim {
  const sayi = mulberry32(tohum);
  return { ...r, v: r.v.map((x) => {
    const u = sayi();
    return u < oran / 2 ? 0 : u < oran ? 255 : x;
  }) };
}

// --- Türev ve kenar ---

export const SOBEL_TUREV = [-1, 0, 1] as const;
export const SOBEL_YUMUSAK = [1, 2, 1] as const;
export const sobelX = (r: Resim) => ayrilabilir(r, SOBEL_TUREV, SOBEL_YUMUSAK);
export const sobelY = (r: Resim) => ayrilabilir(r, SOBEL_YUMUSAK, SOBEL_TUREV);
export const buyukluk = (gx: Resim, gy: Resim): Resim => ({ ...gx, v: gx.v.map((x, i) => Math.sqrt(x * x + gy.v[i]! * gy.v[i]!)) });

// OpenCV'nin Canny'si, 8 bitlik görüntüde, 3 × 3 Sobel ve L1 büyüklük |gx| + |gy| ile. Türev kenarda tekrarla
// hesaplanır. Aşamalar ayrı döner ki sahne her birini gösterebilsin: büyüklük, bastırmadan kalan adaylar ve
// kenarlar. adaylar: 2 güçlü, 1 zayıf, 0 değil.
export function canny(r: Resim, alt: number, ust: number) {
  const { n, m } = r;
  const px = (a: number, b: number) => r.v[tekrarla(a, m) * n + tekrarla(b, n)]!;
  const dx: number[] = [];
  const dy: number[] = [];
  for (let a = 0; a < m; a++) for (let b = 0; b < n; b++) {
    dx.push(px(a - 1, b + 1) - px(a - 1, b - 1) + 2 * (px(a, b + 1) - px(a, b - 1)) + px(a + 1, b + 1) - px(a + 1, b - 1));
    dy.push(px(a + 1, b - 1) - px(a - 1, b - 1) + 2 * (px(a + 1, b) - px(a - 1, b)) + px(a + 1, b + 1) - px(a - 1, b + 1));
  }
  const mag = dx.map((x, i) => Math.abs(x) + Math.abs(dy[i]!));
  if (alt > ust) [alt, ust] = [ust, alt];
  const [lo, hi] = [Math.floor(alt), Math.floor(ust)];
  const M = (a: number, b: number) => (a >= 0 && a < m && b >= 0 && b < n ? mag[a * n + b]! : 0);
  // tan(22,5°) = √2 − 1, 15 bitlik sabit noktada; OpenCV de aynı sayıyı kullanır.
  const TG22 = Math.floor((Math.SQRT2 - 1) * (1 << 15) + 0.5);
  const aday = new Array<number>(n * m).fill(0);
  for (let a = 0; a < m; a++) for (let b = 0; b < n; b++) {
    const i = a * n + b;
    const g = mag[i]!;
    if (g <= lo) continue;
    const [xs, ys] = [dx[i]!, dy[i]!];
    const [x, y] = [Math.abs(xs), Math.abs(ys) * (1 << 15)];
    const tg22x = x * TG22;
    let tepe: boolean;
    if (y < tg22x) tepe = g > M(a, b - 1) && g >= M(a, b + 1);
    else {
      const tg67x = tg22x + x * (1 << 16);
      if (y > tg67x) tepe = g > M(a - 1, b) && g >= M(a + 1, b);
      else {
        const s = (xs < 0) !== (ys < 0) ? -1 : 1;
        tepe = g > M(a - 1, b - s) && g > M(a + 1, b + s);
      }
    }
    if (tepe) aday[i] = g > hi ? 2 : 1;
  }
  // Histerezis: güçlü adaylardan başlayıp sekiz komşulukla zayıf adaylara yayılır.
  const kenar = new Array<number>(n * m).fill(0);
  const yigin: number[] = [];
  aday.forEach((d, i) => {
    if (d === 2) {
      kenar[i] = 255;
      yigin.push(i);
    }
  });
  while (yigin.length) {
    const i = yigin.pop()!;
    const [a, b] = [Math.floor(i / n), i % n];
    for (let u = -1; u <= 1; u++) for (let w = -1; w <= 1; w++) {
      const [c, d] = [a + u, b + w];
      if (c < 0 || c >= m || d < 0 || d >= n) continue;
      const j = c * n + d;
      if (aday[j] === 1 && kenar[j] === 0) {
        kenar[j] = 255;
        yigin.push(j);
      }
    }
  }
  return { dx, dy, mag, aday, kenar: { n, m, v: kenar } as Resim };
}

// --- Fourier: iki boyutlu ayrık Fourier dönüşümü, satırlara sonra sütunlara bir boyutlu FFT ---

function fft1(re: number[], im: number[], ters: boolean) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let boy = 2; boy <= n; boy <<= 1) {
    const aci = ((ters ? 2 : -2) * Math.PI) / boy;
    for (let i = 0; i < n; i += boy) {
      for (let k = 0; k < boy / 2; k++) {
        const [c, s] = [Math.cos(aci * k), Math.sin(aci * k)];
        const [ar, ai] = [re[i + k + boy / 2]!, im[i + k + boy / 2]!];
        const [tr, ti] = [ar * c - ai * s, ar * s + ai * c];
        re[i + k + boy / 2] = re[i + k]! - tr;
        im[i + k + boy / 2] = im[i + k]! - ti;
        re[i + k] = re[i + k]! + tr;
        im[i + k] = im[i + k]! + ti;
      }
    }
  }
  if (ters) for (let i = 0; i < n; i++) {
    re[i] = re[i]! / n;
    im[i] = im[i]! / n;
  }
}

export interface Spektrum {
  readonly n: number;
  readonly re: readonly number[];
  readonly im: readonly number[];
}

export function fft2(r: Resim, ters = false, im0?: readonly number[]): Spektrum {
  const n = r.n;
  const re = [...r.v];
  const im = im0 ? [...im0] : new Array<number>(n * n).fill(0);
  for (let a = 0; a < n; a++) {
    const [sr, si] = [re.slice(a * n, a * n + n), im.slice(a * n, a * n + n)];
    fft1(sr, si, ters);
    for (let b = 0; b < n; b++) [re[a * n + b], im[a * n + b]] = [sr[b]!, si[b]!];
  }
  for (let b = 0; b < n; b++) {
    const sr = Array.from({ length: n }, (_, a) => re[a * n + b]!);
    const si = Array.from({ length: n }, (_, a) => im[a * n + b]!);
    fft1(sr, si, ters);
    for (let a = 0; a < n; a++) [re[a * n + b], im[a * n + b]] = [sr[a]!, si[a]!];
  }
  return { n, re, im };
}

// Sıfır frekansı ortaya taşımak: NumPy'ın fftshift'i. Kare ve çift boyutlu görüntüde kendi tersidir.
export function kaydir<T>(v: readonly T[], n: number): T[] {
  const y = n / 2;
  return v.map((_, i) => v[((Math.floor(i / n) + y) % n) * n + (((i % n) + y) % n)]!);
}

// Ortalanmış spektrumda merkezden uzaklığı yarıçapın içinde kalan frekanslar: alçak geçiren maske.
export function maske(n: number, yaricap: number, alcak: boolean): number[] {
  return Array.from({ length: n * n }, (_, i) => {
    const d = Math.hypot(Math.floor(i / n) - n / 2, (i % n) - n / 2);
    return (d <= yaricap) === alcak ? 1 : 0;
  });
}

export function frekansSuz(r: Resim, yaricap: number, alcak: boolean): Resim {
  const F = fft2(r);
  const ms = kaydir(maske(r.n, yaricap, alcak), r.n);
  const s = fft2({ ...r, v: F.re.map((x, i) => x * ms[i]!) }, true, F.im.map((x, i) => x * ms[i]!));
  return { ...r, v: s.re };
}

export const genlik = (F: Spektrum) => F.re.map((x, i) => Math.hypot(x, F.im[i]!));

// --- Eşikleme ---

export const esikle = (r: Resim, t: number): Resim => ({ ...r, v: r.v.map((x) => (x > t ? 255 : 0)) });

// OpenCV'nin Otsu'su: sınıflar arası varyansı en büyük yapan eşik; her eşiğin varyansı da döner.
export function otsu(r: Resim): { esik: number; varyans: number[] } {
  const h = histogram(r);
  const N_ = r.v.length;
  let mu = 0;
  for (let i = 0; i < 256; i++) mu += i * h[i]!;
  mu *= 1 / N_;
  let [q1, mu1, enBuyuk, esik] = [0, 0, 0, 0];
  const varyans = new Array<number>(256).fill(0);
  const EPS = 1.1920928955078125e-7;
  for (let i = 0; i < 256; i++) {
    const p = h[i]! / N_;
    mu1 *= q1;
    q1 += p;
    const q2 = 1 - q1;
    if (Math.min(q1, q2) < EPS || Math.max(q1, q2) > 1 - EPS) continue;
    mu1 = (mu1 + i * p) / q1;
    const mu2 = (mu - q1 * mu1) / q2;
    const s = q1 * q2 * (mu1 - mu2) * (mu1 - mu2);
    varyans[i] = s;
    if (s > enBuyuk) [enBuyuk, esik] = [s, i];
  }
  return { esik, varyans };
}

// --- Morfoloji: 8 bitlik görüntüde. Görüntünün dışı aşındırmada en büyük, genişletmede en küçük sayılır. ---

export type Bicim = 'kare' | 'arti' | 'elips';

// OpenCV'nin getStructuringElement'i.
export function yapiElemani(bicim: Bicim, k: number): number[] {
  const r = Math.floor(k / 2);
  const out: number[] = [];
  for (let i = 0; i < k; i++) {
    let [j1, j2] = [0, 0];
    if (bicim === 'kare' || (bicim === 'arti' && i === r)) j2 = k;
    else if (bicim === 'arti') [j1, j2] = [r, r + 1];
    else {
      const dy = i - r;
      if (Math.abs(dy) <= r) {
        const dx = yuvarla(r * Math.sqrt((r * r - dy * dy) / (r * r)));
        [j1, j2] = [Math.max(r - dx, 0), Math.min(r + dx + 1, k)];
      }
    }
    for (let j = 0; j < k; j++) out.push(j >= j1 && j < j2 ? 1 : 0);
  }
  return out;
}

function morf(r: Resim, eleman: readonly number[], k: number, enKucuk: boolean): Resim {
  const y = Math.floor(k / 2);
  const out: number[] = [];
  for (let a = 0; a < r.m; a++) for (let b = 0; b < r.n; b++) {
    let s = enKucuk ? 255 : 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      const [c, d] = [a + i - y, b + j - y];
      if (!eleman[i * k + j] || c < 0 || c >= r.m || d < 0 || d >= r.n) continue;
      const x = r.v[c * r.n + d]!;
      s = enKucuk ? Math.min(s, x) : Math.max(s, x);
    }
    out.push(s);
  }
  return { ...r, v: out };
}
export const asindir = (r: Resim, e: readonly number[], k: number) => morf(r, e, k, true);
export const genislet = (r: Resim, e: readonly number[], k: number) => morf(r, e, k, false);
export const ac = (r: Resim, e: readonly number[], k: number) => genislet(asindir(r, e, k), e, k);
export const kapa = (r: Resim, e: readonly number[], k: number) => asindir(genislet(r, e, k), e, k);

// --- Bölge büyütme: tohumdan dört komşulukla BFS. Değeri tohumunkinden en çok tolerans kadar farklı komşu bölgeye
// girer; OpenCV'nin floodFill'i FLOODFILL_FIXED_RANGE ile aynısını yapar. sira, piksellerin bölgeye girdiği sıradır.
export function bolgeBuyut(r: Resim, satir: number, sutun: number, tolerans: number): { bolge: number[]; sira: number[] } {
  const tohum = r.v[satir * r.n + sutun]!;
  const bolge_ = new Array<number>(r.n * r.m).fill(0);
  const sira: number[] = [];
  const kuyruk = [satir * r.n + sutun];
  bolge_[kuyruk[0]!] = 1;
  for (let k = 0; k < kuyruk.length; k++) {
    const i = kuyruk[k]!;
    sira.push(i);
    const [a, b] = [Math.floor(i / r.n), i % r.n];
    for (const [c, d] of [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]] as const) {
      if (c < 0 || c >= r.m || d < 0 || d >= r.n) continue;
      const j = c * r.n + d;
      if (bolge_[j] || Math.abs(r.v[j]! - tohum) > tolerans) continue;
      bolge_[j] = 1;
      kuyruk.push(j);
    }
  }
  return { bolge: bolge_, sira };
}
