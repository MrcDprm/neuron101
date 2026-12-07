import { ADAM } from './inis-yontemleri.ts';
import { tohumluUretec } from './rastgele.ts';
import { DOGRULAMA, DONDURMA, mse, POLINOM, polinomDegeri } from './veri.ts';

// 8. ünitenin aşırı öğrenmeye karşı iki konusu: L1 ve L2 düzenlileştirme ile erken durdurma. İkisi de 3. ünitenin
// dondurma günlerini kullanır; sekiz eğitim günü ve üç doğrulama günü. Python defterleri aynı işlemleri aynı
// sırayla yapar, sayılar birebir tutar.

// ---- L1 ve L2 ----

// Model aşırı öğrenme konusundaki 7. dereceden polinom: t = (x − 22) / 10 ölçeğinde c0 + c1 t + … + c7 t⁷.
export const DERECE = 7;

// λ = 10ᵏ; k −2 ile 1 arasında, çeyrek adımlarla. 0,01'in altında L1'in koordinat inişi çok yavaşlar: λ = 0,01'e
// kadar yolun tamamı yaklaşık 45 000 tur sürer, 0,003'te 100 000 turda bile yakınsamaz.
export const US = { min: -2, max: 1, adim: 0.25 } as const;
export const USLER: readonly number[] = Array.from({ length: Math.round((US.max - US.min) / US.adim) + 1 }, (_, i) => US.min + i * US.adim);

export type Tur = 'l1' | 'l2';
export const turOf = (g: number | undefined): Tur => (Math.round(g ?? 2) === 1 ? 'l1' : 'l2');

// Koordinat inişinin durma ölçütü: bir turda hiçbir katsayı bundan fazla değişmezse yakınsamış sayılır.
export const KOORDINAT = { tolerans: 1e-12, enCokTur: 100_000 } as const;

// Bir günün özellikleri: t, t², …, t⁷. Kesişim c0 ayrı tutulur, ceza almaz.
function ozellikler(x: readonly number[]): number[][] {
  return x.map((a) => {
    const t = (a - POLINOM.merkez) / POLINOM.olcek;
    const p = [t];
    for (let k = 1; k < DERECE; k++) p.push(p[k - 1]! * t);
    return p;
  });
}

// Kısmi pivotlu Gauss eleme: M c = b.
function coz(M: number[][], b: number[]): number[] {
  const m = b.length;
  const A = M.map((satir, r) => [...satir, b[r]!]);
  for (let s = 0; s < m; s++) {
    let pivot = s;
    for (let r = s + 1; r < m; r++) if (Math.abs(A[r]![s]!) > Math.abs(A[pivot]![s]!)) pivot = r;
    [A[s], A[pivot]] = [A[pivot]!, A[s]!];
    for (let r = s + 1; r < m; r++) {
      const f = A[r]![s]! / A[s]![s]!;
      for (let c = s; c <= m; c++) A[r]![c]! -= f * A[s]![c]!;
    }
  }
  const c = new Array<number>(m).fill(0);
  for (let r = m - 1; r >= 0; r--) {
    let toplam = A[r]![m]!;
    for (let k = r + 1; k < m; k++) toplam -= A[r]![k]! * c[k]!;
    c[r] = toplam / A[r]![r]!;
  }
  return c;
}

// L2, yani ridge: J = (1/n) Σ (y − ŷ)² + λ (c1² + … + c7²). Kapalı biçimde (AᵀA / n + λ D) c = Aᵀ y / n; A'nın
// ilk sütunu 1'lerdir, D köşegeninde kesişim için 0, ötekiler için 1 olan matristir. λ = 0 en küçük karelerdir:
// sekiz bilinmeyen, sekiz gün; eğri günlerin hepsinden geçer.
export function l2Uydur(x: readonly number[], y: readonly number[], lambda: number): number[] {
  const A = ozellikler(x).map((p) => [1, ...p]);
  const n = A.length;
  const m = DERECE + 1;
  const M = Array.from({ length: m }, (_, r) =>
    Array.from({ length: m }, (_, c) => {
      let toplam = 0;
      for (let i = 0; i < n; i++) toplam += A[i]![r]! * A[i]![c]!;
      return toplam / n + (r === c && r > 0 ? lambda : 0);
    }),
  );
  const b = Array.from({ length: m }, (_, r) => {
    let toplam = 0;
    for (let i = 0; i < n; i++) toplam += A[i]![r]! * y[i]!;
    return toplam / n;
  });
  return coz(M, b);
}

// L1, yani lasso: J = (1/n) Σ (y − ŷ)² + λ (|c1| + … + |c7|). Kapalı biçimi yoktur; koordinat inişiyle çözülür:
// katsayılar sırayla, ötekiler sabitken en iyi değerine getirilir. Bir katsayının en iyi değeri yumuşak eşiklemedir:
// ρ = (1/n) Σ tₖ r + zₖ cₖ, z = (1/n) Σ tₖ² olmak üzere cₖ = S(ρ, λ/2) / zₖ. |ρ| λ/2'den küçükse katsayı tam 0 olur.
// λ'lar büyükten küçüğe çözülür ve her biri bir öncekinin katsayılarından başlar; küçük λ'da iniş böylece kısalır.
// Sonuç her λ için [c0, c1, …, c7] ve tur sayısı.
export function l1Yolu(x: readonly number[], y: readonly number[], lambdalar: readonly number[]): { c: number[]; tur: number }[] {
  const X = ozellikler(x);
  const n = X.length;
  const z = Array.from({ length: DERECE }, (_, k) => {
    let toplam = 0;
    for (let i = 0; i < n; i++) toplam += X[i]![k]! * X[i]![k]!;
    return toplam / n;
  });
  const c = new Array<number>(DERECE).fill(0);
  return lambdalar.map((lambda) => {
    // Kalanlar r = y − c0 − Σ cₖ tₖ; c0 kalanların ortalamasıyla başlar.
    const tahmin = (i: number) => {
      let toplam = 0;
      for (let k = 0; k < DERECE; k++) toplam += c[k]! * X[i]![k]!;
      return toplam;
    };
    let c0 = 0;
    for (let i = 0; i < n; i++) c0 += y[i]! - tahmin(i);
    c0 /= n;
    const r = Array.from({ length: n }, (_, i) => y[i]! - c0 - tahmin(i));
    let tur = 0;
    while (tur < KOORDINAT.enCokTur) {
      tur++;
      let enBuyuk = 0;
      // Kesişim ceza almaz: kalanların ortalaması kadar kayar.
      let d = 0;
      for (let i = 0; i < n; i++) d += r[i]!;
      d /= n;
      c0 += d;
      for (let i = 0; i < n; i++) r[i]! -= d;
      for (let k = 0; k < DERECE; k++) {
        const eski = c[k]!;
        let rho = 0;
        for (let i = 0; i < n; i++) rho += X[i]![k]! * r[i]!;
        rho = rho / n + z[k]! * eski;
        const a = Math.abs(rho) - lambda / 2;
        const yeni = a > 0 ? (rho > 0 ? a : -a) / z[k]! : 0;
        if (yeni !== eski) {
          const fark = yeni - eski;
          for (let i = 0; i < n; i++) r[i]! -= fark * X[i]![k]!;
          c[k] = yeni;
          if (Math.abs(fark) > enBuyuk) enBuyuk = Math.abs(fark);
        }
      }
      if (enBuyuk < KOORDINAT.tolerans) break;
    }
    return { c: [c0, ...c], tur };
  });
}

export interface Uyum {
  readonly us: number;
  readonly lambda: number;
  readonly c: readonly number[];
  readonly egitim: number;
  readonly dogrulama: number;
  // Tam sıfır olan katsayılar; kesişim sayılmaz.
  readonly sifir: number;
  // Kesişim dışındaki en büyük mutlak katsayı.
  readonly enBuyuk: number;
}

function uyumOf(us: number, lambda: number, c: readonly number[]): Uyum {
  const f = (a: number) => polinomDegeri(c, a);
  const cezali = c.slice(1);
  return {
    us,
    lambda,
    c,
    egitim: mse(DONDURMA.x, DONDURMA.y, f),
    dogrulama: mse(DOGRULAMA.x, DOGRULAMA.y, f),
    sifir: cezali.filter((k) => k === 0).length,
    enBuyuk: Math.max(...cezali.map(Math.abs)),
  };
}

// Veri sabit olduğu için bütün tablo bir kez hesaplanır: iki tür, her λ için katsayılar ve hatalar; bir de λ = 0.
// L1 yolu büyük λ'dan başlar, dizi yine küçükten büyüğe sıralanır.
let tablo: { l1: Uyum[]; l2: Uyum[]; sifir: Uyum } | null = null;
export function duzenlilestirmeTablosu() {
  if (tablo) return tablo;
  const { x, y } = DONDURMA;
  const lambdalar = USLER.map((k) => 10 ** k);
  const l1 = l1Yolu(x, y, [...lambdalar].reverse())
    .reverse()
    .map((s, i) => uyumOf(USLER[i]!, lambdalar[i]!, s.c));
  const l2 = USLER.map((k, i) => uyumOf(k, lambdalar[i]!, l2Uydur(x, y, lambdalar[i]!)));
  tablo = { l1, l2, sifir: uyumOf(-Infinity, 0, l2Uydur(x, y, 0)) };
  return tablo;
}

// Doğrulama hatası en küçük olan λ'nın sırası; eşitlikte küçük λ.
export const enIyiSira = (uyumlar: readonly Uyum[]): number =>
  uyumlar.reduce((m, s, i) => (s.dogrulama < (uyumlar[m]?.dogrulama ?? Infinity) - 1e-12 ? i : m), 0);

// ---- Erken durdurma ----

// Dondurma günlerinde küçük bir ağ: bir girdi, 8 tanh nöronlu bir gizli katman, bir çıktı; tam batch Adam.
// Sıcaklık t = (x − 22) / 5, satış u = (y − 40) / 10 ölçeğine getirilir. Kayıplar ortalama kare hatadır, ama satışın
// kendi biriminde: u'daki hata 10² ile çarpılır, böylece L1 ve L2 konusundaki hatalarla aynı ölçektedir.
// Başlangıç ağırlıkları tohumla çekilir: önce birinci katmanın 8 ağırlığı, sonra 8 sabit terimi ±2 aralığında;
// ardından çıktının 8 ağırlığı ve sabit terimi ±1/√8 aralığında, PyTorch'un nn.Linear varsayılanı gibi.
export const AG = { gizli: 8, oran: 0.05, epok: 1000, ilk: 2, xMerkez: 22, xOlcek: 5, yMerkez: 40, yOlcek: 10 } as const;

// tanh dört işlemle. 1000 epokluk Adam'da son basamaktaki küçük bir fark büyüyebilir: eğitim kaybı sıfıra yaklaşınca
// kalanlar çok küçülür ve Adam gradyanı kendi büyüklüğüne böldüğü için o farkı da büyütür. Math.tanh ve üs alma
// tarayıcıdan tarayıcıya, Python'un math.tanh'ı da işletim sisteminden işletim sistemine son basamakta değişebilir;
// dört işlem ve karekök ise her yerde aynı sonucu verir. eˣ = 2ᵏ eʳ, |r| ≤ ln 2 / 2; eʳ Taylor serisiyle.
const LN2 = 0.6931471805599453;
function ustel(x: number): number {
  const k = Math.floor(x / LN2 + 0.5);
  const r = x - k * LN2;
  let terim = 1;
  let toplam = 1;
  for (let i = 1; i <= 16; i++) {
    terim = (terim * r) / i;
    toplam += terim;
  }
  let iki = 1;
  for (let i = 0; i < Math.abs(k); i++) iki *= 2;
  return k >= 0 ? toplam * iki : toplam / iki;
}
export function tanh(x: number): number {
  if (x > 20) return 1;
  if (x < -20) return -1;
  const e = ustel(2 * x);
  return (e - 1) / (e + 1);
}

export interface Egitim {
  // e. epoktan sonraki kayıplar; 0. eleman eğitimden öncesidir, dizi AG.epok + 1 uzunluğundadır.
  readonly egitim: number[];
  readonly dogrulama: number[];
}

export function agiEgit(tohum: number): Egitim {
  const r = tohumluUretec(tohum);
  const U = (a: number) => a * (2 * r.sayi() - 1);
  const H = AG.gizli;
  const s = 1 / Math.sqrt(H);
  const W1 = Array.from({ length: H }, () => U(AG.ilk));
  const b1 = Array.from({ length: H }, () => U(AG.ilk));
  const W2 = Array.from({ length: H }, () => U(s));
  const b2 = [U(s)];
  const p = [W1, b1, W2, b2];
  const m = p.map((a) => a.map(() => 0));
  const v = p.map((a) => a.map(() => 0));

  const olcekX = (a: readonly number[]) => a.map((x) => (x - AG.xMerkez) / AG.xOlcek);
  const olcekY = (a: readonly number[]) => a.map((y) => (y - AG.yMerkez) / AG.yOlcek);
  const [t, u] = [olcekX(DONDURMA.x), olcekY(DONDURMA.y)];
  const [td, ud] = [olcekX(DOGRULAMA.x), olcekY(DOGRULAMA.y)];

  // Bir günün gizli çıktıları ve ağın tahmini.
  const ileri = (ti: number) => {
    const h = W1.map((w, j) => tanh(w * ti + b1[j]!));
    let o = 0;
    for (let j = 0; j < H; j++) o += h[j]! * W2[j]!;
    return { h, o: o + b2[0]! };
  };
  const kayip = (tt: readonly number[], uu: readonly number[]) => {
    let toplam = 0;
    for (let i = 0; i < tt.length; i++) {
      const fark = ileri(tt[i]!).o - uu[i]!;
      toplam += fark * fark;
    }
    return (toplam / tt.length) * AG.yOlcek * AG.yOlcek;
  };

  const egitim = [kayip(t, u)];
  const dogrulama = [kayip(td, ud)];
  const n = t.length;
  // β₁ᵉ ve β₂ᵉ çarpılarak birikir; üs alma kullanılmaz.
  let b1e = 1;
  let b2e = 1;
  for (let e = 1; e <= AG.epok; e++) {
    b1e *= ADAM.beta1;
    b2e *= ADAM.beta2;
    // Geri yayılım: d = ∂L/∂o, L = (1/n) Σ (o − u)².
    const g = p.map((a) => a.map(() => 0));
    for (let i = 0; i < n; i++) {
      const { h, o } = ileri(t[i]!);
      const d = (2 * (o - u[i]!)) / n;
      for (let j = 0; j < H; j++) {
        g[2]![j]! += h[j]! * d;
        const dh = d * W2[j]! * (1 - h[j]! * h[j]!);
        g[0]![j]! += dh * t[i]!;
        g[1]![j]! += dh;
      }
      g[3]![0]! += d;
    }
    // Adam, PyTorch'un varsayılanlarıyla; m ve v ilk epoklarda (1 − βᵉ) ile düzeltilir.
    for (let a = 0; a < p.length; a++) {
      for (let j = 0; j < p[a]!.length; j++) {
        const gj = g[a]![j]!;
        m[a]![j] = ADAM.beta1 * m[a]![j]! + (1 - ADAM.beta1) * gj;
        v[a]![j] = ADAM.beta2 * v[a]![j]! + (1 - ADAM.beta2) * gj * gj;
        const mh = m[a]![j]! / (1 - b1e);
        const vh = v[a]![j]! / (1 - b2e);
        p[a]![j]! -= (AG.oran * mh) / (Math.sqrt(vh) + ADAM.eps);
      }
    }
    egitim.push(kayip(t, u));
    dogrulama.push(kayip(td, ud));
  }
  return { egitim, dogrulama };
}

// Sabırla erken durdurma: doğrulama kaybı en iyisinden küçük olunca en iyi epok o olur ve sayaç sıfırlanır;
// olmazsa sayaç bir artar. Sayaç sabra ulaşınca eğitim durur; Keras'ın EarlyStopping'i de sabrı böyle sayar.
// Keras ilk en iyiyi sonsuz alır, burada eğitimden önceki kayıp ilk en iyi sayılır. Bu veride iki yol her tohumda ve
// her sabırda aynı epokta durur, çünkü birinci epoktaki doğrulama kaybı hep başlangıçtakinden küçüktür.
export function erkenDurdur(dogrulama: readonly number[], sabir: number): { enIyi: number; dur: number; durdu: boolean } {
  let enIyi = 0;
  let sayac = 0;
  for (let e = 1; e < dogrulama.length; e++) {
    if (dogrulama[e]! < dogrulama[enIyi]!) {
      enIyi = e;
      sayac = 0;
    } else if (++sayac >= sabir) {
      return { enIyi, dur: e, durdu: true };
    }
  }
  return { enIyi, dur: dogrulama.length - 1, durdu: false };
}

// Dizinin en küçük elemanının yeri; eşitlikte önceki.
export const enKucukYer = (a: readonly number[]): number => a.reduce((m, v, i) => (v < a[m]! ? i : m), 0);
