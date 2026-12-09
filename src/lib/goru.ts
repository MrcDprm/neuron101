import TUVAL from './goru-tuval.json';
import VIDEO from './goru-video.json';
import { medyanFiltre, type Resim } from './goruntu.ts';

// Bilgisayarlı görü ünitesinin öğrenmeyen hesapları: arka plan çıkarma, HOG, IoU, NMS, bölge önerileri, ölçekleme,
// Kalman filtresi ve kimlik eşleme. Her biri bir kütüphanenin sonucunu verecek biçimde yazılmıştır: OpenCV,
// scikit-image, torchvision ve SciPy. Testler yerelde bu kütüphanelerden alınan sayılarla karşılaştırır.
// Görüntülerde 0 boş kağıt, 255 kalemdir.

// --- Veri: tuvaller ve video ---

// evrisimli.ts'teki baytlar ile aynıdır ama oradan alınmaz: evrisimli.ts 10. ünitenin ağırlık dosyasını yükler ve
// ağ kullanmayan görü sayfalarının paketine de girerdi.
function baytlar(b64: string): number[] {
  const s = atob(b64);
  return Array.from({ length: s.length }, (_, i) => s.charCodeAt(i));
}

// Kutu: sol, üst, sağ, alt. Sağ ve alt dahil değildir; 3 piksel genişliğinde bir kutunun eni x2 - x1 = 3'tür.
export type Kutu = readonly [number, number, number, number];
export interface Etiketli {
  readonly kutu: Kutu;
  readonly sinif: number;
}

export const KENAR = TUVAL.kenar;
export interface TespitTuvali {
  readonly resim: Resim;
  readonly gercek: readonly Etiketli[];
}
export const TESPIT: readonly TespitTuvali[] = TUVAL.tespit.map((t) => ({
  resim: { n: KENAR, m: KENAR, v: baytlar(t.bayt) },
  gercek: t.kutular.map(([x1, y1, x2, y2, c]) => ({ kutu: [x1!, y1!, x2!, y2!] as const, sinif: c! })),
}));
// Segmentasyon tuvalleri: etiket her piksel için 0 kağıt, 1 rakam, 2 harf.
export const SEGMENTASYON: readonly { resim: Resim; etiket: readonly number[] }[] = TUVAL.segmentasyon.map((t) => ({
  resim: { n: KENAR, m: KENAR, v: baytlar(t.bayt) },
  etiket: baytlar(t.etiket),
}));

export const VIDEO_EN = VIDEO.en;
export const VIDEO_BOY = VIDEO.boy;
export const KARE_SAYISI = VIDEO.kare;
const KARE_BAYT = baytlar(VIDEO.kareler);
export const KARELER: readonly Resim[] = Array.from({ length: KARE_SAYISI }, (_, t) => ({
  n: VIDEO_EN,
  m: VIDEO_BOY,
  v: KARE_BAYT.slice(t * VIDEO_EN * VIDEO_BOY, (t + 1) * VIDEO_EN * VIDEO_BOY),
}));
// Videodaki her rakamın her karedeki gerçek kutusu; kadrajın dışındaysa null.
export const NESNELER: readonly { rakam: number; kutular: readonly (Kutu | null)[] }[] = VIDEO.nesneler.map((n) => ({
  rakam: n.rakam,
  kutular: n.kutular.map((k) => (k ? ([k[0]!, k[1]!, k[2]!, k[3]!] as const) : null)),
}));
// Ölçüm gürültüsü için standart normal sayılar: kare, nesne, eksen sırasıyla.
export const GURULTU: readonly number[] = VIDEO.z;

// --- Arka plan çıkarma ---

// İki karenin piksel piksel mutlak farkı: OpenCV'nin absdiff'i.
export const fark = (a: Resim, b: Resim): Resim => ({ ...a, v: a.v.map((x, i) => Math.abs(x - b.v[i]!)) });

// Eşikten büyük fark 255, değilse 0: OpenCV'nin THRESH_BINARY'si.
export const esikle = (r: Resim, esik: number): Resim => ({ ...r, v: r.v.map((x) => (x > esik ? 255 : 0)) });

// Koşan ortalama: arka plan her karede yeni kareye doğru öğrenme hızı kadar kayar. OpenCV'nin accumulateWeighted'ı:
// arka = (1 − hız) × arka + hız × kare. İlk arka plan ilk karedir. Dönen dizinin t'ncisi, t'nci kare gelmeden önceki
// arka plandır; t'nci kare onunla karşılaştırılır.
export function arkaPlanlar(kareler: readonly Resim[], hiz: number): Resim[] {
  const sonuc: Resim[] = [];
  let arka = kareler[0]!.v.slice();
  for (const k of kareler) {
    sonuc.push({ ...k, v: arka.slice() });
    arka = arka.map((a, i) => (1 - hiz) * a + hiz * k.v[i]!);
  }
  return sonuc;
}

// Ön plan maskesi: eşiklenmiş fark, sonra 3 × 3 medyan filtre; komşularının çoğu kapalı olan tek tük gürültü
// pikselleri silinir. Videodaki rakamların çizgisi 2 piksel kalınlığında olduğu için 3 × 3 açma onları da siler,
// medyan ise çoğunu tutar. OpenCV'nin medianBlur'u gibi.
export const onPlan = (kare: Resim, arka: Resim, esik: number, temizle = true): Resim => {
  const m = esikle(fark(kare, arka), esik);
  return temizle ? medyanFiltre(m, 3) : m;
};

// --- HOG: scikit-image'ın hog'u, 9 yön, hücre başına piksel ve hücre bloğu verilen kadar, L2-Hys normalleştirme ---

export interface Hog {
  // Hücre histogramları: hücre satırı, hücre sütunu, yön sırasıyla.
  readonly hucreler: number[];
  readonly hucreSatir: number;
  readonly hucreSutun: number;
  // Özellik vektörü: blok satırı, blok sütunu, bloktaki hücre satırı ve sütunu, yön sırasıyla.
  readonly ozellik: number[];
  readonly gx: number[];
  readonly gy: number[];
  readonly buyukluk: number[];
  readonly aci: number[];
}

export const YON = 9;

// Değerler 0-1 arasıdır; bayt görüntü 255'e bölünür. Gradyan merkezi farktır: sağdaki eksi soldaki, alttaki eksi
// üstteki. Kenar satır ve sütunlarda gradyan sıfırdır. Açı 0 ile 180 derece arasıdır, yön işareti atılır.
export function hog(r: Resim, hucre = 4, blok = 2): Hog {
  const { n, m } = r;
  const x = r.v.map((b) => b / 255);
  const gx = Array<number>(n * m).fill(0);
  const gy = Array<number>(n * m).fill(0);
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      if (j > 0 && j < n - 1) gx[i * n + j] = x[i * n + j + 1]! - x[i * n + j - 1]!;
      if (i > 0 && i < m - 1) gy[i * n + j] = x[(i + 1) * n + j]! - x[(i - 1) * n + j]!;
    }
  }
  const buyukluk = gx.map((g, i) => Math.hypot(g, gy[i]!));
  const aci = gx.map((g, i) => {
    const a = ((Math.atan2(gy[i]!, g) * 180) / Math.PI) % 180;
    return a < 0 ? a + 180 : a;
  });
  // scikit-image hücre toplamını 32 bitlik sayıyla tutar; aynı sonuç için her toplama Math.fround'dan geçer.
  const hucreSatir = Math.floor(m / hucre);
  const hucreSutun = Math.floor(n / hucre);
  const genislik = 180 / YON;
  const hucreler: number[] = [];
  for (let a = 0; a < hucreSatir; a++) {
    for (let b = 0; b < hucreSutun; b++) {
      for (let k = 0; k < YON; k++) {
        const bas = Math.fround(genislik * k);
        const son = Math.fround(genislik * (k + 1));
        let toplam = 0;
        for (let i = a * hucre; i < (a + 1) * hucre; i++) {
          for (let j = b * hucre; j < (b + 1) * hucre; j++) {
            const o = aci[i * n + j]!;
            if (o >= son || o < bas) continue;
            toplam = Math.fround(toplam + buyukluk[i * n + j]!);
          }
        }
        hucreler.push(Math.fround(toplam / (hucre * hucre)));
      }
    }
  }
  const EPS = 1e-5;
  const ozellik: number[] = [];
  for (let a = 0; a + blok <= hucreSatir; a++) {
    for (let b = 0; b + blok <= hucreSutun; b++) {
      const v: number[] = [];
      for (let i = 0; i < blok; i++) for (let j = 0; j < blok; j++) for (let k = 0; k < YON; k++) v.push(hucreler[((a + i) * hucreSutun + b + j) * YON + k]!);
      const kare = (u: number[]) => Math.sqrt(u.reduce((t, z) => t + z * z, 0) + EPS * EPS);
      const n1 = kare(v);
      const kirpik = v.map((z) => Math.min(z / n1, 0.2));
      const n2 = kare(kirpik);
      ozellik.push(...kirpik.map((z) => z / n2));
    }
  }
  return { hucreler, hucreSatir, hucreSutun, ozellik, gx, gy, buyukluk, aci };
}

// --- Kutular: IoU ve NMS, torchvision.ops'taki gibi ---

export const alan = (k: Kutu) => (k[2] - k[0]) * (k[3] - k[1]);

export function kesisim(a: Kutu, b: Kutu): Kutu | null {
  const k = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] as const;
  return k[2] > k[0] && k[3] > k[1] ? k : null;
}

// Kesişim alanı bölü birleşim alanı. Kutular değmiyorsa 0; ikisinin de alanı sıfırsa torchvision gibi NaN.
export function iou(a: Kutu, b: Kutu): number {
  const ortak = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return ortak / (alan(a) + alan(b) - ortak);
}

// Köşe ve merkez gösterimi: x1, y1, x2, y2 ile merkez x, merkez y, en, boy.
export const merkezli = (k: Kutu): Kutu => [(k[0] + k[2]) / 2, (k[1] + k[3]) / 2, k[2] - k[0], k[3] - k[1]];
export const koseli = (m: Kutu): Kutu => [m[0] - m[2] / 2, m[1] - m[3] / 2, m[0] + m[2] / 2, m[1] + m[3] / 2];

// Açgözlü NMS: kutular güvene göre sıralanır, sıradaki kutu tutulur ve onunla IoU'su eşikten büyük olan bütün
// kutular elenir. Tutulanların sırası döner, güveni en yüksek önce. Eşit güvenlerde önce gelen kutu önce sayılır.
// adimlar, her tutulan kutunun hangi kutuları elediğini söyler.
export function nms(kutular: readonly Kutu[], guven: readonly number[], esik: number): { tutulan: number[]; adimlar: { tutulan: number; elenen: number[] }[] } {
  const sira = guven.map((_, i) => i).sort((a, b) => guven[b]! - guven[a]! || a - b);
  const elendi = new Set<number>();
  const tutulan: number[] = [];
  const adimlar: { tutulan: number; elenen: number[] }[] = [];
  for (const i of sira) {
    if (elendi.has(i)) continue;
    tutulan.push(i);
    const elenen: number[] = [];
    for (const j of sira) {
      if (j === i || elendi.has(j) || tutulan.includes(j)) continue;
      if (iou(kutular[i]!, kutular[j]!) > esik) {
        elendi.add(j);
        elenen.push(j);
      }
    }
    adimlar.push({ tutulan: i, elenen });
  }
  return { tutulan, adimlar };
}

// --- Bölge önerileri: seçici aramanın sade hali, scripts/goru_egit.py'deki oneriler ile aynı ---

export const ESIKLER = [0.3, 0.6] as const;
export const EN_KUCUK_ALAN = 3;

// Eşiğin üstündeki piksellerin 8 komşulu bağlantılı bileşenleri. Bileşenler, ilk pikselinin satır satır taramadaki
// sırasıyla numaralanır. OpenCV'nin connectedComponentsWithStats'ı iki satırlık bloklarla taradığı için bu sırayı her
// zaman izlemez; Python tarafı OpenCV'nin sonucunu ilk piksele göre yeniden sıralar. EN_KUCUK_ALAN'dan küçükler atılır.
export function bilesenler(r: Resim, esik: number): Kutu[] {
  const { n, m } = r;
  const sinir = esik * 255;
  const etiket = Array<number>(n * m).fill(-1);
  const sonuc: Kutu[] = [];
  for (let i = 0; i < n * m; i++) {
    if (etiket[i] !== -1 || !(r.v[i]! > sinir)) continue;
    const yigin = [i];
    etiket[i] = sonuc.length;
    let [x1, y1, x2, y2, adet] = [n, m, 0, 0, 0];
    while (yigin.length) {
      const p = yigin.pop()!;
      const [y, x] = [Math.floor(p / n), p % n];
      [x1, y1, x2, y2] = [Math.min(x1, x), Math.min(y1, y), Math.max(x2, x + 1), Math.max(y2, y + 1)];
      adet++;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [yy, xx] = [y + dy, x + dx];
          if (yy < 0 || yy >= m || xx < 0 || xx >= n) continue;
          const q = yy * n + xx;
          if (etiket[q] === -1 && r.v[q]! > sinir) {
            etiket[q] = etiket[i]!;
            yigin.push(q);
          }
        }
      }
    }
    sonuc.push([x1, y1, x2, y2]);
    if (adet < EN_KUCUK_ALAN) sonuc.pop();
  }
  return sonuc;
}

// İki kutu arasındaki boşluk: yatay ve dikey açıklıkların toplamı; değiyorlarsa 0.
export const bosluk = (a: Kutu, b: Kutu) => Math.max(0, Math.max(a[0], b[0]) - Math.min(a[2], b[2])) + Math.max(0, Math.max(a[1], b[1]) - Math.min(a[3], b[3]));

// Her eşikte bileşenler bulunur; en yakın iki bölge birleştirilir ve birleşim yeni bir öneri olur, tek bölge kalana
// kadar. Aynı kutu iki kez önerilmez.
export function oneriler(r: Resim): Kutu[] {
  const sonuc: Kutu[] = [];
  for (const esik of ESIKLER) {
    let bolgeler = bilesenler(r, esik);
    sonuc.push(...bolgeler);
    while (bolgeler.length > 1) {
      let en = { d: Infinity, i: 0, j: 0 };
      for (let i = 0; i < bolgeler.length; i++) {
        for (let j = i + 1; j < bolgeler.length; j++) {
          const d = bosluk(bolgeler[i]!, bolgeler[j]!);
          if (d < en.d) en = { d, i, j };
        }
      }
      const [a, b] = [bolgeler[en.i]!, bolgeler[en.j]!];
      const yeni: Kutu = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
      bolgeler = [...bolgeler.filter((_, k) => k !== en.i && k !== en.j), yeni];
      sonuc.push(yeni);
    }
  }
  return sonuc.filter((k, i) => sonuc.findIndex((z) => z.every((v, j) => v === k[j])) === i);
}

// Kutuyu kesip boy × boy'a çift doğrusal ara değerle ölçekler, PyTorch'un F.interpolate'i gibi: align_corners
// kapalı, kaynak koordinatı sıfırın altına düşerse sıfır. Değerler 0-1 arasıdır.
export function kirpOlcekle(r: Resim, k: Kutu, boy = 16): number[] {
  const [x1, y1, x2, y2] = k.map(Math.round) as unknown as Kutu;
  const [en, yuk] = [x2 - x1, y2 - y1];
  const kaynak = (cikis: number, giris: number) => {
    const olcek = giris / cikis;
    return Array.from({ length: cikis }, (_, d) => {
      const s = Math.max(0, olcek * (d + 0.5) - 0.5);
      const a = Math.floor(s);
      return { a, b: a < giris - 1 ? a + 1 : a, l: s - a };
    });
  };
  const sat = kaynak(boy, yuk);
  const sut = kaynak(boy, en);
  const deger = (i: number, j: number) => r.v[(y1 + i) * r.n + x1 + j]! / 255;
  const out: number[] = [];
  for (const h of sat) {
    for (const w of sut) {
      out.push((1 - h.l) * ((1 - w.l) * deger(h.a, w.a) + w.l * deger(h.a, w.b)) + h.l * ((1 - w.l) * deger(h.b, w.a) + w.l * deger(h.b, w.b)));
    }
  }
  return out;
}

// R-CNN'in kutu düzeltmesi: merkez öneri boyunca kayar, en ve boy üstel oranla büyür ya da küçülür.
// Çevre payı: öneri kutusu her kenarda enin ve boyun dörtte biri kadar büyütülür, R-CNN'deki gibi. Öneri
// sınıflayıcısı nesnenin kutunun dışına taşıp taşmadığını ancak böyle görür.
export function baglamli(k: Kutu): Kutu {
  const [x1, y1, x2, y2] = k.map(Math.round) as unknown as Kutu;
  const [px, py] = [Math.floor((x2 - x1 + 2) / 4), Math.floor((y2 - y1 + 2) / 4)];
  return [x1 - px, y1 - py, x2 + px, y2 + py];
}

// Çevre paylı kırpıntı: tuvalin dışına taşan kısım kağıttır, yani sıfır.
export function baglamliKirp(r: Resim, k: Kutu, boy = 16): number[] {
  const P = r.n;
  const genis: Resim = { n: r.n + 2 * P, m: r.m + 2 * P, v: Array.from({ length: (r.n + 2 * P) * (r.m + 2 * P) }, (_, i) => {
    const [s, c] = [Math.floor(i / (r.n + 2 * P)) - P, (i % (r.n + 2 * P)) - P];
    return s < 0 || c < 0 || s >= r.m || c >= r.n ? 0 : r.v[s * r.n + c]!;
  }) };
  const b = baglamli(k);
  return kirpOlcekle(genis, [b[0] + P, b[1] + P, b[2] + P, b[3] + P], boy);
}

// torchvision'ın BoxCoder'ı gibi en ve boy düzeltmesi log(1000 / 16)'da kırpılır; ağ çok büyük bir sayı verirse kutu
// sonsuza büyümez.
export const DUZELTME_SINIRI = Math.log(1000 / 16);

export function duzelt(p: Kutu, d: readonly number[]): Kutu {
  const [pw, ph] = [p[2] - p[0], p[3] - p[1]];
  const [cx, cy] = [(p[0] + p[2]) / 2 + d[0]! * pw, (p[1] + p[3]) / 2 + d[1]! * ph];
  const [w, h] = [pw * Math.exp(Math.min(d[2]!, DUZELTME_SINIRI)), ph * Math.exp(Math.min(d[3]!, DUZELTME_SINIRI))];
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}

// --- Kalman filtresi: sabit hız modeli, OpenCV'nin KalmanFilter'ı gibi ---

// Durum: x, y, hız x, hız y. Bir karede konum hız kadar ilerler. Ölçülen yalnızca konumdur. Süreç gürültüsü q × I,
// ölçüm gürültüsü r × I.
export interface Kalman {
  readonly x: number[];
  readonly P: number[];
}
const F_MAT = [1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1];

const carp = (a: readonly number[], b: readonly number[], n: number, k: number, m: number) =>
  Array.from({ length: n * m }, (_, i) => {
    let t = 0;
    for (let j = 0; j < k; j++) t += a[Math.floor(i / m) * k + j]! * b[j * m + (i % m)]!;
    return t;
  });
const devrik = (a: readonly number[], n: number, m: number) => Array.from({ length: n * m }, (_, i) => a[(i % n) * m + Math.floor(i / n)]!);

// İlk ölçümden başlar: konum ölçülen yer, hız sıfır. Konum belirsizliği ölçüm gürültüsü kadar, hız belirsizliği büyük.
export const kalmanBaslat = (z: readonly [number, number], r: number, hizBelirsizligi = 25): Kalman => ({
  x: [z[0], z[1], 0, 0],
  P: [r, 0, 0, 0, 0, r, 0, 0, 0, 0, hizBelirsizligi, 0, 0, 0, 0, hizBelirsizligi],
});

// Tahmin: x⁻ = F x, P⁻ = F P Fᵀ + Q.
export function kalmanTahmin(k: Kalman, q: number): Kalman {
  const x = carp(F_MAT, k.x, 4, 4, 1);
  const P = carp(carp(F_MAT, k.P, 4, 4, 4), devrik(F_MAT, 4, 4), 4, 4, 4).map((v, i) => v + (i % 5 === 0 ? q : 0));
  return { x, P };
}

// Düzeltme: K = P⁻ Hᵀ (H P⁻ Hᵀ + R)⁻¹, x = x⁻ + K (z − H x⁻), P = P⁻ − K H P⁻. H ilk iki durumu seçer.
export function kalmanDuzelt(k: Kalman, z: readonly [number, number], r: number): Kalman & { kazanc: number[] } {
  const P = k.P;
  // S = H P Hᵀ + R: P'nin sol üst 2 × 2'si.
  const [a, b, c, d] = [P[0]! + r, P[1]!, P[4]!, P[5]! + r];
  const det = a * d - b * c;
  const Si = [d / det, -b / det, -c / det, a / det];
  // P Hᵀ: P'nin ilk iki sütunu, 4 × 2.
  const PHt = Array.from({ length: 8 }, (_, i) => P[Math.floor(i / 2) * 4 + (i % 2)]!);
  const K = carp(PHt, Si, 4, 2, 2);
  const yenilik = [z[0] - k.x[0]!, z[1] - k.x[1]!];
  const x = k.x.map((v, i) => v + K[i * 2]! * yenilik[0]! + K[i * 2 + 1]! * yenilik[1]!);
  // H P⁻: P'nin ilk iki satırı.
  const HP = P.slice(0, 8);
  const KHP = carp(K, HP, 4, 2, 4);
  return { x, P: P.map((v, i) => v - KHP[i]!), kazanc: K };
}

// Belirsizlik elipsi: konum kovaryansının özdeğerleri ve büyük eksenin açısı. Yarı eksenler sigma kadar.
export function elips(P: readonly number[], sigma = 2): { rx: number; ry: number; aci: number } {
  const [a, b, d] = [P[0]!, P[1]!, P[5]!];
  const iz = (a + d) / 2;
  const kok = Math.sqrt(((a - d) / 2) ** 2 + b * b);
  return { rx: sigma * Math.sqrt(iz + kok), ry: sigma * Math.sqrt(Math.max(0, iz - kok)), aci: (Math.atan2(2 * b, a - d) * 90) / Math.PI };
}

// --- Takip için ölçümler ---

export interface Olcum {
  readonly kutu: Kutu;
  // Ölçümün geldiği gerçek nesne; yalnızca sahnede renk ve doğruluk içindir, takipçi bunu bilmez.
  readonly nesne: number;
}

// Bir karenin tespitleri: kadrajda en az 6 piksel görünen her rakamın gerçek kutusu, merkezi sigma × standart normal
// kadar kaydırılmış. ortme açıksa önden geçen rakamın arkasında kalan rakam, kutuları 0,15'ten fazla örtüşünce
// tespit edilmez. Listede sonra gelen rakam öndedir.
export function olcumler(t: number, sigma: number, ortme: boolean): Olcum[] {
  const sonuc: Olcum[] = [];
  NESNELER.forEach((n, i) => {
    const k = n.kutular[t];
    if (!k || k[2] - k[0] < 6 || k[3] - k[1] < 6) return;
    if (ortme && NESNELER.some((o, j) => j > i && o.kutular[t] && iou(k, o.kutular[t]!) > 0.15)) return;
    const z = (e: number) => GURULTU[(t * NESNELER.length + i) * 2 + e]! * sigma;
    sonuc.push({ kutu: [k[0] + z(0), k[1] + z(1), k[2] + z(0), k[3] + z(1)], nesne: i });
  });
  return sonuc;
}

// --- Takip: SORT'un küçük hali ---

export interface Iz {
  readonly kimlik: number;
  readonly kalman: Kalman;
  // Kutunun eni ve boyu: son eşlenen ölçümden.
  readonly en: number;
  readonly boy: number;
  // Art arda kaç karede ölçümle eşlenmedi.
  readonly kayip: number;
  // Karelerdeki düzeltilmiş merkezler; ölçüm gelmeyen karede tahmin.
  readonly gecmis: readonly (readonly [number, number])[];
}

export interface TakipKaresi {
  readonly olcumler: readonly Olcum[];
  // Bu karenin tahminleri, ölçümler gelmeden önce: kimlik ve kutu.
  readonly tahminler: readonly { kimlik: number; kutu: Kutu; P: readonly number[] }[];
  // Eşlenen tahmin ve ölçüm çiftleri: kimlik ve ölçümün sırası.
  readonly eslesme: readonly { kimlik: number; olcum: number; iou: number }[];
  readonly izler: readonly Iz[];
}

export const EN_AZ_IOU = 0.1;
export const EN_COK_KAYIP = 3;

// Her karede: izler Kalman'la bir kare ileri tahmin edilir, tahmin kutularıyla ölçümler 1 − IoU maliyetiyle
// eşlenir. IoU'su EN_AZ_IOU'dan küçük eşleme sayılmaz. Eşlenen iz düzeltilir; eşlenmeyen ölçüm yeni bir kimlikle
// yeni iz açar; EN_COK_KAYIP kareden uzun süre ölçüm alamayan iz silinir. kalmanAcik değilse tahmin son konumdur.
export function takip(sigma: number, q: number, ortme: boolean, kalmanAcik = true, kareSayisi = KARE_SAYISI): TakipKaresi[] {
  const r = Math.max(0.25, sigma * sigma);
  let izler: Iz[] = [];
  let sonraki = 1;
  const kareler: TakipKaresi[] = [];
  for (let t = 0; t < kareSayisi; t++) {
    const gelen = olcumler(t, sigma, ortme);
    const tahminli = izler.map((z) => ({ ...z, kalman: kalmanAcik ? kalmanTahmin(z.kalman, q) : z.kalman }));
    const tahminler = tahminli.map((z) => ({ kimlik: z.kimlik, kutu: koseli([z.kalman.x[0]!, z.kalman.x[1]!, z.en, z.boy]), P: z.kalman.P }));
    const maliyet = tahminler.map((p) => gelen.map((o) => 1 - iou(p.kutu, o.kutu)));
    const eslesme = eslestir(maliyet)
      .map(([i, j]) => ({ kimlik: tahminler[i]!.kimlik, olcum: j, iou: 1 - maliyet[i]![j]! }))
      .filter((e) => e.iou >= EN_AZ_IOU);
    const yeni: Iz[] = [];
    for (const z of tahminli) {
      const e = eslesme.find((x) => x.kimlik === z.kimlik);
      if (e) {
        const o = gelen[e.olcum]!.kutu;
        const m = merkezli(o);
        const k = kalmanAcik ? kalmanDuzelt(z.kalman, [m[0], m[1]], r) : { x: [m[0], m[1], 0, 0], P: z.kalman.P };
        yeni.push({ ...z, kalman: { x: k.x, P: k.P }, en: m[2], boy: m[3], kayip: 0, gecmis: [...z.gecmis, [k.x[0]!, k.x[1]!]] });
      } else if (z.kayip + 1 <= EN_COK_KAYIP) {
        yeni.push({ ...z, kayip: z.kayip + 1, gecmis: [...z.gecmis, [z.kalman.x[0]!, z.kalman.x[1]!]] });
      }
    }
    gelen.forEach((o, j) => {
      if (eslesme.some((e) => e.olcum === j)) return;
      const m = merkezli(o.kutu);
      yeni.push({ kimlik: sonraki++, kalman: kalmanBaslat([m[0], m[1]], r), en: m[2], boy: m[3], kayip: 0, gecmis: [[m[0], m[1]]] });
    });
    izler = yeni;
    kareler.push({ olcumler: gelen, tahminler, eslesme, izler });
  }
  return kareler;
}

// --- Kimlik eşleme ---

// Toplam maliyeti en küçük eşleme: maliyet satır × sütun. Satırlardan ya da sütunlardan hangisi azsa hepsi eşlenir;
// SciPy'ın linear_sum_assignment'ı da bunu verir. Burada nesne sayısı küçük olduğu için bütün eşlemeler denenir.
export function eslestir(maliyet: readonly (readonly number[])[]): [number, number][] {
  const satir = maliyet.length;
  const sutun = maliyet[0]?.length ?? 0;
  if (!satir || !sutun) return [];
  const devrikMi = satir > sutun;
  const M = devrikMi ? Array.from({ length: sutun }, (_, j) => maliyet.map((s) => s[j]!)) : maliyet;
  const [a, b] = [M.length, M[0]!.length];
  let en: { t: number; s: number[] } = { t: Infinity, s: [] };
  const kullan = Array<boolean>(b).fill(false);
  const sec: number[] = [];
  const dene = (i: number, t: number) => {
    if (t >= en.t) return;
    if (i === a) {
      en = { t, s: sec.slice() };
      return;
    }
    for (let j = 0; j < b; j++) {
      if (kullan[j]) continue;
      kullan[j] = true;
      sec.push(j);
      dene(i + 1, t + M[i]![j]!);
      sec.pop();
      kullan[j] = false;
    }
  };
  dene(0, 0);
  const cift = en.s.map((j, i) => (devrikMi ? [j, i] : [i, j]) as [number, number]);
  return cift.sort((x, y) => x[0] - y[0]);
}
