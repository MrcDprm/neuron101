import { al, dogrusal, relu, sigmoid, type Agirlik } from './autoencoder.ts';

// GAN'ların tarayıcıdaki hesabı. Rakam GAN'ı: üretici 8 boyutlu gürültüden 64 ReLU birimiyle 256 piksel üretir,
// ayırıcı 256 pikselden 64 LeakyReLU birimiyle tek bir sayı verir; sigmoid'i o sayıyı olasılığa çevirir. Düzlem
// GAN'ları: iki gizli katmanlı, 32 birimli, LeakyReLU'lu küçük ağlar; üretici 2 boyutlu gürültüden düzlemde bir
// nokta, ayırıcı bir noktadan tek sayı verir. Ağırlıklar scripts/uretici_egit.py'de PyTorch'la eğitildi.
export const Z = 8;

const katman = (a: Agirlik, ad: string, x: readonly number[]) => dogrusal(al(a, `${ad}.weight`), al(a, `${ad}.bias`), x);
const sizinti = (x: readonly number[]) => x.map((v) => (v > 0 ? v : 0.2 * v));

export const uret = (a: Agirlik, z: readonly number[]) => katman(a, 'b', relu(katman(a, 'a', z))).map(sigmoid);
export const ayir = (a: Agirlik, x: readonly number[]) => katman(a, 'b', sizinti(katman(a, 'a', x)))[0]!;

// Düzlemin küçük ağları: a, b, c katmanları.
export const kucuk = (a: Agirlik, x: readonly number[]) => katman(a, 'c', sizinti(katman(a, 'b', sizinti(katman(a, 'a', x)))));

// Üretici kaybının ayırıcının çıktısına, sigmoid'den önceki sayıya göre türevi. D = sigmoid(l).
// Doyan kayıp log(1 − D): türevi −D; ayırıcı sahteyi kolayca yakaladığında D sıfıra yakındır, türev de.
// Doymayan kayıp −log D: türevi −(1 − D); D sıfıra yakınken türev −1'e yakındır.
export const doyanTurev = (d: number) => -d;
export const doymayanTurev = (d: number) => -(1 - d);

// Çember üstündeki 8 kümenin merkezleri; yarıçap 2.
export const MERKEZLER: readonly (readonly [number, number])[] = Array.from({ length: 8 }, (_, k) => [2 * Math.cos((2 * Math.PI * k) / 8), 2 * Math.sin((2 * Math.PI * k) / 8)] as const);

// Üretilen noktaların kümelere dağılımı: her nokta en yakın merkeze sayılır, uzaklığı eşikten küçükse. kume, en az
// en kadar nokta düşen küme sayısıdır; oran, bir kümeye yakın düşen noktaların payı.
export function kumeSay(noktalar: readonly (readonly number[])[], esik = 0.2, en = 1) {
  const sayi = Array<number>(8).fill(0);
  let yakin = 0;
  for (const [x, y] of noktalar) {
    let iyi = 0;
    let d = Infinity;
    MERKEZLER.forEach(([mx, my], k) => {
      const u = Math.hypot(x! - mx, y! - my);
      if (u < d) [d, iyi] = [u, k];
    });
    if (d < esik) {
      sayi[iyi]!++;
      yakin++;
    }
  }
  return { sayi, kume: sayi.filter((s) => s >= en).length, oran: noktalar.length ? yakin / noktalar.length : 0 };
}
