import { tohumluUretec, type Uretec } from './rastgele.ts';
import { DONDURMA } from './veri.ts';

// 8. ünitenin ağın içiyle ilgili hesapları: gradyanın zincir boyunca katman katman çarpılması, başlangıç
// ağırlıklarının katmanlardaki sapmaya etkisi, dropout maskeleri ve batch normalization.

export type AktivasyonAdi = 'sigmoid' | 'tanh' | 'relu';
const AKTIVASYONLAR: readonly AktivasyonAdi[] = ['sigmoid', 'tanh', 'relu'];
// Girdi panelindeki seçim bir sayıdır: 1 sigmoid, 2 tanh, 3 ReLU.
export const aktivasyonOf = (n: number): AktivasyonAdi => AKTIVASYONLAR[Math.min(2, Math.max(0, Math.round(n) - 1))] ?? 'sigmoid';

export function aktivasyon(ad: AktivasyonAdi, z: number): number {
  if (ad === 'sigmoid') return 1 / (1 + Math.exp(-z));
  if (ad === 'tanh') return Math.tanh(z);
  return Math.max(0, z);
}

// Eğim f′(z), nöronun çıktısı a = f(z) üzerinden: sigmoid için a(1 − a), tanh için 1 − a². ReLU'nun eğimi
// pozitif tarafta 1, öbür tarafta 0'dır.
export function egim(ad: AktivasyonAdi, z: number, a: number): number {
  if (ad === 'sigmoid') return a * (1 - a);
  if (ad === 'tanh') return 1 - a * a;
  return z > 0 ? 1 : 0;
}

// Her katmanda tek nöron olan zincir: aₖ = f(w · aₖ₋₁), a₀ = x. Bütün ağırlıklar aynı w, sapma yok. Kayıp
// C = ½ (a_L − t)². Geri yayılımda son nöronun hatası δ_L = (a_L − t) · f′(z_L), öncekilerinki
// δₖ = δₖ₊₁ · w · f′(zₖ). k. ağırlığın gradyanı δₖ · aₖ₋₁'dir. Diziler 0'dan başlar: delta[0] ilk nöronun hatası.
export function zincir(ad: AktivasyonAdi, w: number, derinlik: number, x = 1, t = 0) {
  const a = [x];
  const z: number[] = [];
  const egimler: number[] = [];
  for (let k = 0; k < derinlik; k++) {
    const zk = w * (a[k] ?? 0);
    const ak = aktivasyon(ad, zk);
    z.push(zk);
    a.push(ak);
    egimler.push(egim(ad, zk, ak));
  }
  const delta = new Array<number>(derinlik).fill(0);
  const son = a[derinlik] ?? 0;
  delta[derinlik - 1] = (son - t) * (egimler[derinlik - 1] ?? 0);
  for (let k = derinlik - 2; k >= 0; k--) delta[k] = (delta[k + 1] ?? 0) * w * (egimler[k] ?? 0);
  const gradyan = delta.map((d, k) => d * (a[k] ?? 0));
  return { z, a, egim: egimler, delta, gradyan, kayip: 0.5 * (son - t) ** 2 };
}

// Başlangıç ağırlıkları konusunun ağı: 6 katman, her katmanda 32 nöron, 64 örneklik bir yığın. Tohum sabit:
// kurallar aynı rastgele sayıları kullanır, yalnızca ölçekleri değişir. Defter bu hesabı saf Python'da yapar;
// boyutlar testin birkaç saniyede bitmesi için küçük tutuldu.
export const BASLANGIC = { katman: 6, noron: 32, ornek: 64, tohum: 1 } as const;

export type KuralAdi = 'kucuk' | 'buyuk' | 'xavier' | 'he';
const KURALLAR: readonly KuralAdi[] = ['kucuk', 'buyuk', 'xavier', 'he'];
// Girdi panelindeki seçim: 1 küçük, 2 büyük, 3 Xavier, 4 He.
export const kuralOf = (n: number): KuralAdi => KURALLAR[Math.min(3, Math.max(0, Math.round(n) - 1))] ?? 'kucuk';

// Ağırlıkların çekildiği normal dağılımın sapması. n katmana giren nöron sayısıdır. Xavier'in genel hali
// √(2 / (n_giren + n_cikan)); burada katmanlar eşit genişlikte olduğu için √(1 / n)'e iner.
export function kuralSapmasi(kural: KuralAdi, n: number): number {
  if (kural === 'kucuk') return 0.01;
  if (kural === 'buyuk') return 1;
  if (kural === 'xavier') return Math.sqrt(1 / n);
  return Math.sqrt(2 / n);
}

type Matris = number[][];

const matris = (satir: number, sutun: number, deger: () => number): Matris =>
  Array.from({ length: satir }, () => Array.from({ length: sutun }, deger));

// Bütün hücrelerin standart sapması, n'ye bölünerek.
export function sapmaOf(m: readonly (readonly number[])[]): number {
  let toplam = 0;
  let adet = 0;
  for (const satir of m) {
    for (const v of satir) {
      toplam += v;
      adet++;
    }
  }
  const ort = toplam / adet;
  let kare = 0;
  for (const satir of m) for (const v of satir) kare += (v - ort) ** 2;
  return Math.sqrt(kare / adet);
}

// A · B ve A · Bᵀ; toplamlar defterdeki Python ile aynı sırada yapılır ki sayılar birebir tutsun.
function carp(a: Matris, b: Matris): Matris {
  const n = b.length;
  const m = b[0]?.length ?? 0;
  return a.map((satir) => {
    const sonuc = new Array<number>(m).fill(0);
    for (let j = 0; j < m; j++) {
      let t = 0;
      for (let k = 0; k < n; k++) t += (satir[k] ?? 0) * (b[k]?.[j] ?? 0);
      sonuc[j] = t;
    }
    return sonuc;
  });
}

function carpDevrik(a: Matris, b: Matris): Matris {
  return a.map((satir) => b.map((bs) => {
    let t = 0;
    for (let k = 0; k < bs.length; k++) t += (satir[k] ?? 0) * (bs[k] ?? 0);
    return t;
  }));
}

export type Gidis = 'soner' | 'buyur' | 'korunur' | 'doyar';

// Son katmanın ilk katmana oranına göre gidişat: beşte birin altı söner, beş katın üstü büyür. tanh'te
// son katmandaki nöronların yarısından çoğu ±0,99'un dışındaysa sapma korunsa bile nöronlar doymuştur.
export const gidisOf = (oran: number, doyan = 0): Gidis => (doyan >= 0.5 ? 'doyar' : oran < 0.2 ? 'soner' : oran > 5 ? 'buyur' : 'korunur');

// İleri: H₀ = X, Zₖ = Hₖ₋₁ · Wₖ, Hₖ = f(Zₖ); her katmanın çıktısının sapması. Geri: son katmanın hatası δ, sapması
// 1 olan rastgele sayılar; δₖ₋₁ = (δₖ · Wₖᵀ) ⊙ f′(Zₖ₋₁). ileri[0] girdinin sapması, geri[k − 1] k. katmanınki,
// toplam[k − 1] k. katmanın aktivasyondan önceki toplamlarınınki.
export function katmanIstatistigi(kural: KuralAdi, ad: 'tanh' | 'relu', b: typeof BASLANGIC = BASLANGIC) {
  const r: Uretec = tohumluUretec(b.tohum);
  const s = kuralSapmasi(kural, b.noron);
  const X = matris(b.ornek, b.noron, () => r.normal());
  const W = Array.from({ length: b.katman }, () => matris(b.noron, b.noron, () => r.normal() * s));
  const H: Matris[] = [X];
  const Z: Matris[] = [];
  for (let k = 0; k < b.katman; k++) {
    const zk = carp(H[k] ?? [], W[k] ?? []);
    Z.push(zk);
    H.push(zk.map((satir) => satir.map((v) => aktivasyon(ad, v))));
  }
  const D: Matris[] = new Array<Matris>(b.katman);
  D[b.katman - 1] = matris(b.ornek, b.noron, () => r.normal());
  for (let k = b.katman - 1; k > 0; k--) {
    const g = carpDevrik(D[k] ?? [], W[k] ?? []);
    const onceki = Z[k - 1] ?? [];
    const cikti = H[k] ?? [];
    D[k - 1] = g.map((satir, i) => satir.map((v, j) => v * egim(ad, onceki[i]?.[j] ?? 0, cikti[i]?.[j] ?? 0)));
  }
  const ileri = H.map(sapmaOf);
  const toplam = Z.map(sapmaOf);
  const geri = D.map(sapmaOf);
  const sonKatman = H[b.katman] ?? [];
  const doyan = ad === 'tanh' ? sonKatman.flat().filter((v) => Math.abs(v) > 0.99).length / (b.ornek * b.noron) : 0;
  const ilkIleri = ileri[0] ?? 1;
  const sonGeri = geri[b.katman - 1] ?? 1;
  return {
    sigma: s,
    ileri,
    toplam,
    geri,
    doyan,
    ileriOran: (ileri[b.katman] ?? 0) / ilkIleri,
    geriOran: (geri[0] ?? 0) / sonGeri,
  };
}

// Dropout konusunun ağı: 2 girdi, dörder nöronlu iki ReLU gizli katman, doğrusal bir çıktı. Ağırlıklar sabit;
// seçilirken dropout'suz ağdaki bütün gizli nöronların pozitif olmasına bakıldı, kapanan her nöron fark edilsin.
export const DROPOUT_AG = {
  x: [1, 0.5],
  W1: [
    [0.6, 0.4],
    [-0.3, 0.9],
    [0.8, -0.2],
    [0.5, 0.5],
  ],
  b1: [0.1, 0.2, 0, -0.1],
  W2: [
    [0.5, -0.2, 0.4, 0.3],
    [0.2, 0.6, -0.1, 0.5],
    [-0.3, 0.4, 0.7, 0.2],
    [0.4, 0.3, 0.2, -0.4],
  ],
  b2: [0.1, 0, 0.1, 0.2],
  v: [0.8, -0.5, 0.6, 0.7],
  c: 0.1,
} as const;

// Her nöron p olasılıkla kapanır: çekilen sayı p'den küçükse. Dizide true kalan nöron demektir.
export const maskeCek = (r: Uretec, p: number, adet = 4): boolean[] => Array.from({ length: adet }, () => r.sayi() >= p);

// Ters dropout: kalan nöronların çıktısı 1 / (1 − p) ile çarpılır; maske verilmezse ağ tam çalışır, çıkarımdaki gibi.
// Maskenin kapattığı nöronun çıktısı 0'dır; sonraki katman onu hiç görmez.
export function dropoutIleri(p: number, maske1: readonly boolean[] | null, maske2: readonly boolean[] | null) {
  const A = DROPOUT_AG;
  const olcek = 1 / (1 - p);
  const uygula = (h: readonly number[], m: readonly boolean[] | null) => h.map((v, i) => (m ? (m[i] ? v * olcek : 0) : v));
  const z1 = A.W1.map((satir, i) => (satir[0] ?? 0) * (A.x[0] ?? 0) + (satir[1] ?? 0) * (A.x[1] ?? 0) + (A.b1[i] ?? 0));
  const h1 = uygula(z1.map((v) => Math.max(0, v)), maske1);
  const z2 = A.W2.map((satir, i) => satir.reduce((t, w, j) => t + w * (h1[j] ?? 0), 0) + (A.b2[i] ?? 0));
  const h2 = uygula(z2.map((v) => Math.max(0, v)), maske2);
  const y = A.v.reduce((t, w, j) => t + w * (h2[j] ?? 0), 0) + A.c;
  return { h1, h2, y, olcek };
}

// Batch normalization: her sütun kendi ortalaması ve sapmasıyla normalleşir, sonra γ ile ölçeklenip β ile kayar.
// ε sıfıra bölmeyi önler; PyTorch'un varsayılanıyla aynı. ort ve varyans verilirse batch'in kendi istatistiği
// yerine onlar kullanılır: çıkarımdaki gibi.
export const BN_EPS = 1e-5;
// Dondurmacının sekiz günü, satırlar günler, sütunlar sıcaklık ve satış.
export const BN_GUNLER: readonly (readonly number[])[] = DONDURMA.x.map((x, i) => [x, DONDURMA.y[i] ?? 0]);

export function sutunIstatistigi(X: readonly (readonly number[])[]) {
  const m = X.length;
  const n = X[0]?.length ?? 0;
  const ort = Array.from({ length: n }, (_, j) => X.reduce((t, s) => t + (s[j] ?? 0), 0) / m);
  const varyans = Array.from({ length: n }, (_, j) => X.reduce((t, s) => t + ((s[j] ?? 0) - (ort[j] ?? 0)) ** 2, 0) / m);
  return { ort, varyans };
}

export function batchNorm(X: readonly (readonly number[])[], gamma: readonly number[], beta: readonly number[], ist = sutunIstatistigi(X)) {
  const sapma = ist.varyans.map((v) => Math.sqrt(v + BN_EPS));
  const xhat = X.map((s) => s.map((v, j) => (v - (ist.ort[j] ?? 0)) / (sapma[j] ?? 1)));
  const y = xhat.map((s) => s.map((v, j) => (gamma[j] ?? 1) * v + (beta[j] ?? 0)));
  return { ort: ist.ort, varyans: ist.varyans, sapma, xhat, y };
}
