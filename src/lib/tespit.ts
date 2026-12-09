import HOG_VERI from './goru-hog.json';
import ONERI from './goru-oneri.json';
import TEK from './goru-tek.json';
import UNET from './goru-unet.json';
import { evrisim, havuzla, relu, softmax, tamBagli, tensor, type Katman, type Tensor } from './evrisimli.ts';
import { baglamliKirp, duzelt, nms, oneriler, type Kutu } from './goru.ts';
import { yuvarla, type Resim } from './goruntu.ts';

// Bilgisayarlı görü ünitesinin öğrenen modelleri: HOG ve piksel üstünde doğrusal sınıflayıcı, öneri sınıflayıcısı,
// tek aşamalı tespit ağı ve U-Net. Ağırlıklar scripts/goru_egit.py ile PyTorch'ta eğitildi ve dört basamağa
// yuvarlandı. Hesaplar float64'tür; testler PyTorch'un float64 sonucuyla karşılaştırır.

const katman = (a: Record<string, number[]>, ad: string, cikis: number, k: number): Katman => ({ w: a[`${ad}.weight`]!, b: a[`${ad}.bias`]!, cikis, k });
const girdi48 = (r: Resim): Tensor => tensor(1, r.m, r.n, r.v.map((x) => x / 255));
const enBuyugu = (v: readonly number[]) => v.indexOf(Math.max(...v));
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

// --- HOG ve ham piksel üstünde doğrusal sınıflayıcı ---

export const HOG_ISIKLAR: readonly (readonly [number, number])[] = HOG_VERI.isiklar.map(([a, b]) => [a!, b!] as const);
export const HOG_DOGRULUK = HOG_VERI.dogruluk;
export const hogSkor = (ozellik: readonly number[]) => tamBagli(ozellik, HOG_VERI.hog.weight, HOG_VERI.hog.bias);
export const pikselSkor = (bayt: readonly number[]) => tamBagli(bayt.map((x) => x / 255), HOG_VERI.piksel.weight, HOG_VERI.piksel.bias);
// Işık değişimi: kağıt griye döner, kalemle kağıt arasındaki fark azalır. Bayt = 255 × (kağıt + fark × kalem),
// yarımlar çifte yuvarlanır; eğitim betiğindeki np.round ile aynı işlem sırası ve aynı yuvarlama.
export function isikla(bayt: readonly number[], duzey: number): number[] {
  const [kagit, fark] = HOG_ISIKLAR[duzey]!;
  return bayt.map((x) => yuvarla((kagit + fark * (x / 255)) * 255));
}

// --- Öneri sınıflayıcısı: 10. ünitenin küçük ağı 11 sınıfla ve kutu başı ---

export const ARKA_PLAN = 10;
const O = ONERI.agirlik as Record<string, number[]>;
const O1 = katman(O, 'ag.c1', 8, 3);
const O2 = katman(O, 'ag.c2', 16, 3);
export const ONERI_DOGRULUK = ONERI.dogruluk;

export interface OneriSonucu {
  readonly skor: number[];
  readonly olasilik: number[];
  readonly tahmin: number;
  readonly duzeltme: number[];
}
// Girdi baglamliKirp'in verdiği 16 × 16 çevre paylı kırpıntı, değerler 0-1 arası.
export function oneriSinifla(kirpinti: readonly number[]): OneriSonucu {
  const o = relu(evrisim(havuzla(relu(evrisim(tensor(1, 16, 16, kirpinti.slice()), O1))), O2)).v;
  const skor = tamBagli(o, O['ag.fc.weight']!, O['ag.fc.bias']!);
  const olasilik = softmax(skor);
  return { skor, olasilik, tahmin: enBuyugu(olasilik), duzeltme: tamBagli(o, O['kutu.weight']!, O['kutu.bias']!) };
}

// İki aşamalı tespit: öneriler kesilip sınıflanır; arka plan olmayan ve güveni eşikten büyük önerilerin kutusu
// düzeltilir, sonra NMS'ten geçer.
export function ikiAsamali(r: Resim, guvenEsigi = 0.5, nmsEsigi = 0.3) {
  const adaylar = oneriler(r).map((kutu) => ({ kutu, ...oneriSinifla(baglamliKirp(r, kutu)) }));
  const nesneler = adaylar
    .map((a, i) => ({ i, a }))
    .filter(({ a }) => a.tahmin !== ARKA_PLAN && a.olasilik[a.tahmin]! > guvenEsigi)
    .map(({ i, a }) => ({ oneri: i, kutu: duzelt(a.kutu, a.duzeltme), sinif: a.tahmin, guven: a.olasilik[a.tahmin]! }));
  const { tutulan } = nms(
    nesneler.map((n) => n.kutu),
    nesneler.map((n) => n.guven),
    nmsEsigi,
  );
  return { adaylar, nesneler, sonuc: tutulan.map((i) => nesneler[i]!) };
}

// --- Tek aşamalı tespit ağı ---

export const IZGARA = 6;
export const HUCRE = 8;
const T = TEK.agirlik as Record<string, number[]>;
const T1 = katman(T, 'c1', 8, 3);
const T2 = katman(T, 'c2', 16, 3);
const T3 = katman(T, 'c3', 16, 3);
const T4 = katman(T, 'c4', 16, 3);
const TB = katman(T, 'bas', 15, 1);
export const TEK_OLCUT = TEK.olcut;

export interface HucreTahmini {
  readonly satir: number;
  readonly sutun: number;
  // Nesne olasılığı, sınıf olasılıkları ve ikisinin çarpımı olan güven.
  readonly nesne: number;
  readonly olasilik: number[];
  readonly sinif: number;
  readonly guven: number;
  readonly kutu: Kutu;
  // Ham çıktının merkez, en ve boy kısmı sigmoid'den geçmiş hali: hücre içindeki x ve y, tuvale göre en ve boy.
  readonly yer: readonly [number, number, number, number];
}

// 48 × 48 → üç kez evrişim, ReLU, pooling → 6 × 6 → evrişim, ReLU → 1 × 1 evrişim, 15 kanal.
export function tekIleri(r: Resim) {
  const x = girdi48(r);
  const a1 = havuzla(relu(evrisim(x, T1, 1, 1)));
  const a2 = havuzla(relu(evrisim(a1, T2, 1, 1)));
  const a3 = havuzla(relu(evrisim(a2, T3, 1, 1)));
  const a4 = relu(evrisim(a3, T4, 1, 1));
  const cikis = evrisim(a4, TB);
  const hucreler: HucreTahmini[] = [];
  for (let s = 0; s < IZGARA; s++) {
    for (let c = 0; c < IZGARA; c++) {
      const k = (ch: number) => cikis.v[(ch * IZGARA + s) * IZGARA + c]!;
      const nesne = sigmoid(k(0));
      const olasilik = softmax(Array.from({ length: 10 }, (_, i) => k(5 + i)));
      const sinif = enBuyugu(olasilik);
      const yer = [sigmoid(k(1)), sigmoid(k(2)), sigmoid(k(3)), sigmoid(k(4))] as const;
      const [cx, cy, w, h] = [(c + yer[0]) * HUCRE, (s + yer[1]) * HUCRE, yer[2] * r.n, yer[3] * r.m];
      hucreler.push({ satir: s, sutun: c, nesne, olasilik, sinif, guven: nesne * olasilik[sinif]!, kutu: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], yer });
    }
  }
  return { a1, a2, a3, a4, cikis, hucreler };
}

// Güveni eşikten büyük hücrelerin kutuları, sonra NMS.
export function tekAsamali(r: Resim, guvenEsigi = 0.5, nmsEsigi = 0.3) {
  const ileri = tekIleri(r);
  const adaylar = ileri.hucreler.filter((h) => h.guven > guvenEsigi);
  const { tutulan } = nms(
    adaylar.map((h) => h.kutu),
    adaylar.map((h) => h.guven),
    nmsEsigi,
  );
  return { ...ileri, adaylar, sonuc: tutulan.map((i) => adaylar[i]!) };
}

// --- U-Net ---

// Ters evrişim, çekirdek 2 ve stride 2: her girdi pikseli çıktıda 2 × 2'lik bir kareye yayılır. Ağırlık
// PyTorch'taki gibi giriş kanalı, çıkış kanalı, satır, sütun sırasıyladır.
export function tersEvrisim(x: Tensor, w: readonly number[], b: readonly number[]): Tensor {
  const cikis = b.length;
  const y = tensor(cikis, x.h * 2, x.w * 2);
  for (let o = 0; o < cikis; o++) {
    for (let r = 0; r < x.h; r++) {
      for (let c = 0; c < x.w; c++) {
        for (let a = 0; a < 2; a++) {
          for (let d = 0; d < 2; d++) {
            let t = b[o]!;
            for (let i = 0; i < x.c; i++) t += x.v[(i * x.h + r) * x.w + c]! * w[((i * cikis + o) * 2 + a) * 2 + d]!;
            y.v[(o * y.h + 2 * r + a) * y.w + 2 * c + d] = t;
          }
        }
      }
    }
  }
  return y;
}

// Kanallar art arda eklenir: önce a'nın kanalları, sonra b'ninki. PyTorch'un torch.cat(dim=1)'i.
export const birlestir = (a: Tensor, b: Tensor): Tensor => tensor(a.c + b.c, a.h, a.w, [...a.v, ...b.v]);

export const UNET_OLCUT = { unet: { piksel: UNET.unet.pikselDogruluk, iou: UNET.unet.sinifIou }, atlamasiz: { piksel: UNET.atlamasiz.pikselDogruluk, iou: UNET.atlamasiz.sinifIou } };

function unetKatmanlari(atlama: boolean) {
  const a = (atlama ? UNET.unet.agirlik : UNET.atlamasiz.agirlik) as Record<string, number[]>;
  return {
    e1: katman(a, 'e1', 8, 3),
    e2: katman(a, 'e2', 16, 3),
    orta: katman(a, 'orta', 16, 3),
    y1: { w: a['y1.weight']!, b: a['y1.bias']! },
    d1: katman(a, 'd1', 8, 3),
    y2: { w: a['y2.weight']!, b: a['y2.bias']! },
    d2: katman(a, 'd2', 8, 3),
    cikis: katman(a, 'cikis', 3, 1),
  };
}
const UNET_KATMAN = { true: unetKatmanlari(true), false: unetKatmanlari(false) };

// Daralan yol: 48 → 24 → 12. Genişleyen yol: ters evrişimle 12 → 24 → 48; atlama açıksa her adımda daralan yolun
// aynı boydaki haritası kanallara eklenir. Sonuç her piksel için üç skor ve en büyüğünün sınıfı.
export function unetIleri(r: Resim, atlama = true) {
  const K = UNET_KATMAN[`${atlama}`];
  const x = girdi48(r);
  const e1 = relu(evrisim(x, K.e1, 1, 1));
  const e2 = relu(evrisim(havuzla(e1), K.e2, 1, 1));
  const orta = relu(evrisim(havuzla(e2), K.orta, 1, 1));
  const y1 = relu(tersEvrisim(orta, K.y1.w, K.y1.b));
  const d1 = relu(evrisim(atlama ? birlestir(y1, e2) : y1, K.d1, 1, 1));
  const y2 = relu(tersEvrisim(d1, K.y2.w, K.y2.b));
  const d2 = relu(evrisim(atlama ? birlestir(y2, e1) : y2, K.d2, 1, 1));
  const cikis = evrisim(d2, K.cikis);
  const alan = r.n * r.m;
  const sinif = Array.from({ length: alan }, (_, i) => enBuyugu([cikis.v[i]!, cikis.v[alan + i]!, cikis.v[2 * alan + i]!]));
  return { e1, e2, orta, y1, d1, y2, d2, cikis, sinif };
}

// Ölçütler: piksel doğruluğu ve her sınıfın IoU'su; kesişim bölü birleşim, piksel sayılarıyla.
export function segmentasyonOlcutu(tahmin: readonly number[], gercek: readonly number[]) {
  const dogru = tahmin.filter((t, i) => t === gercek[i]).length / tahmin.length;
  const iou = [0, 1, 2].map((c) => {
    let [kesisim, birlesim] = [0, 0];
    tahmin.forEach((t, i) => {
      if (t === c && gercek[i] === c) kesisim++;
      if (t === c || gercek[i] === c) birlesim++;
    });
    return birlesim ? kesisim / birlesim : 1;
  });
  return { dogru, iou };
}
