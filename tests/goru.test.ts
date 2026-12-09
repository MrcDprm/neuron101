import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import HOG_VERI from '@/lib/goru-hog.json';
import TUVAL from '@/lib/goru-tuval.json';
import {
  arkaPlanlar,
  bilesenler,
  duzelt,
  DUZELTME_SINIRI,
  eslestir,
  fark,
  esikle,
  hog,
  iou,
  kalmanBaslat,
  kalmanDuzelt,
  kalmanTahmin,
  KARELER,
  kirpOlcekle,
  nms,
  oneriler,
  onPlan,
  TESPIT,
  takip,
  type Kutu,
} from '@/lib/goru';
import { HOG_ISIKLAR, isikla } from '@/lib/tespit';
import { ayni, baytlar } from './referans';

// scripts/goru_referans.py ile yerelde OpenCV, scikit-image, torchvision ve SciPy'dan alınan sonuçlar.
interface Referans {
  arkaPlan: { hiz: number; esik: number; arka: number[][]; maske: string }[];
  kareFarki: { esik: number; maske: string };
  hog: { hucre: number; ozellik: number[][]; ilk: number[] }[];
  iou: { a: Kutu[]; b: Kutu[]; iou: number[][] };
  nms: { kutular: Kutu[]; guven: number[]; esik: number; tutulan: number[] }[];
  bilesenler: Record<string, number[][]>[];
  kirp: { kutu: Kutu; toplam: number[] }[];
  duzelt: { kutu: Kutu; d: number[]; sonuc: number[] }[];
  isikla: number[][];
  kalman: { q: number; r: number; z: [number, number][]; adimlar: Record<'tahmin' | 'Ptahmin' | 'duzelt' | 'P' | 'kazanc', number[]>[] }[];
  eslestir: { maliyet: number[][]; cift: [number, number][] }[];
  oneriAg: { skor: number[]; kutu: number[]; tahmin: number[] };
  tekAg: number[][];
  unet: Record<'unet' | 'atlamasiz', { cikis: number[][]; sinif: string[] }>;
}
const R = JSON.parse(readFileSync(new URL('./veri/goru-referans.json', import.meta.url), 'utf8')) as Referans;


describe('arka plan çıkarma OpenCV ile aynı', () => {
  it.each(R.arkaPlan.map((a) => [a.hiz, a.esik, a] as const))('koşan ortalama, hız %s, eşik %s', (hiz, esik, a) => {
    const arkalar = arkaPlanlar(KARELER, hiz);
    arkalar.forEach((b, t) => ayni(b.v, a.arka[t]!, `arka ${t}`));
    const maske = baytlar(a.maske);
    const boy = KARELER[0]!.v.length;
    KARELER.forEach((k, t) => expect(onPlan(k, arkalar[t]!, esik).v, `kare ${t}`).toEqual(maske.slice(t * boy, (t + 1) * boy)));
  });

  it('ardışık kare farkı', () => {
    const maske = baytlar(R.kareFarki.maske);
    const boy = KARELER[0]!.v.length;
    for (let t = 1; t < KARELER.length; t++) {
      expect(esikle(fark(KARELER[t]!, KARELER[t - 1]!), R.kareFarki.esik).v, `kare ${t}`).toEqual(maske.slice((t - 1) * boy, t * boy));
    }
  });
});

describe('HOG scikit-image ile aynı', () => {
  const ornekler = baytlar(HOG_VERI.ornekler);
  it.each(R.hog.map((h) => [h.hucre, h] as const))('hücre %s piksel', (hucre, h) => {
    const resimler = Array.from({ length: ornekler.length / 256 }, (_, i) => ({ n: 16, m: 16, v: ornekler.slice(i * 256, (i + 1) * 256) }));
    const ilk = hog(resimler[0]!, hucre).ozellik;
    expect(ilk.length).toBe(h.ilk.length);
    ilk.forEach((x, i) => expect(Math.abs(x - h.ilk[i]!), `özellik ${i}`).toBeLessThanOrEqual(1e-12));
    resimler.forEach((r, i) => ayni(hog(r, hucre).ozellik, h.ozellik[i]!, `örnek ${i}`));
  });

  it('özellik vektörü 324 sayı; ışık değişimi özelliği neredeyse değiştirmez', () => {
    const r = TESPIT[0]!.resim;
    const kirpinti = { n: 16, m: 16, v: kirpOlcekle(r, TESPIT[0]!.gercek[0]!.kutu).map((x) => Math.round(x * 255)) };
    const a = hog(kirpinti).ozellik;
    const b = hog({ ...kirpinti, v: kirpinti.v.map((x) => 40 + 0.5 * x) }).ozellik;
    expect(a.length).toBe(324);
    expect(Math.max(...a.map((x, i) => Math.abs(x - b[i]!)))).toBeLessThan(0.05);
  });
});

describe('IoU ve NMS torchvision ile aynı', () => {
  it('IoU, kenar durumlarıyla: aynı kutu, değen kutular, sıfır alan, iç içe', () => {
    const { a, b, iou: ref } = R.iou;
    a.forEach((x, i) => b.forEach((y, j) => expect(Math.abs(iou(x, y) - ref[i]![j]!), `${i}, ${j}`).toBeLessThanOrEqual(1e-12)));
    expect(iou(a[0]!, b[0]!)).toBe(1);
    expect(iou(a[1]!, b[1]!)).toBe(0);
    expect(iou(a[2]!, b[2]!)).toBe(0);
    expect(iou(a[3]!, b[3]!)).toBeCloseTo(16 / 100, 12);
  });

  it.each(R.nms.map((n) => [n.kutular.length, n.esik, n] as const))('%s kutu, eşik %s', (_, esik, n) => {
    expect(nms(n.kutular, n.guven, esik).tutulan).toEqual(n.tutulan);
  });

  it('eşit güvende önce gelen kutu tutulur; elenen kutu başkasını eleyemez', () => {
    const k: Kutu[] = [
      [0, 0, 10, 10],
      [1, 0, 11, 10],
      [2, 0, 12, 10],
    ];
    expect(nms(k, [0.5, 0.5, 0.4], 0.5).tutulan).toEqual([0]);
    // 0 ile 1'in IoU'su 0,82, 1 elenir. 0 ile 2'nin IoU'su 0,67, eşiğin altında kaldığı için 2 tutulur; 1 ile 2'nin
    // IoU'su da 0,82 ama elenmiş 1 onu eleyemez.
    expect(nms(k, [0.9, 0.8, 0.7], 0.7).tutulan).toEqual([0, 2]);
  });
});

describe('bölge önerileri ve ölçekleme', () => {
  it('bağlantılı bileşenler OpenCV ile aynı', () => {
    R.bilesenler.forEach((b, i) => {
      for (const esik of [0.3, 0.6]) {
        const ref = b[String(esik)]!.filter((x) => x[4]! >= 3).map((x) => x.slice(0, 4));
        expect(bilesenler(TESPIT[i]!.resim, esik), `tuval ${i}, eşik ${esik}`).toEqual(ref);
      }
    });
  });

  it('bileşenler ilk pikselin satır satır sırasıyla numaralanır', () => {
    // OpenCV bu görüntüde önce 1. satırdaki bileşeni verir; Python tarafı yeniden sıralar.
    const v = Array<number>(6 * 20).fill(0);
    [10, 11, 12].forEach((x) => (v[x] = 255));
    [2, 3, 4].forEach((x) => (v[20 + x] = 255));
    expect(bilesenler({ n: 20, m: 6, v }, 0.5)).toEqual([
      [10, 0, 13, 1],
      [2, 1, 5, 2],
    ]);
  });

  it('kutu düzeltmesi torchvision BoxCoder ile aynı, büyük en ve boy düzeltmesi kırpılır', () => {
    for (const z of R.duzelt) {
      duzelt(z.kutu, z.d).forEach((x, i) => expect(x, `${z.kutu.join(',')} ${z.d.join(',')}`).toBeCloseTo(z.sonuc[i]!, 9));
    }
    expect(R.duzelt.some((z) => z.d[3]! > DUZELTME_SINIRI)).toBe(true);
  });

  it('ışık değişimi eğitim betiğindeki np.round ile aynı, bütün baytlarda', () => {
    const hepsi = Array.from({ length: 256 }, (_, i) => i);
    HOG_ISIKLAR.forEach((_, d) => expect(isikla(hepsi, d), `düzey ${d}`).toEqual(R.isikla[d]));
  });

  it('öneriler eğitim betiğindekiyle aynı', () => {
    TUVAL.tespit.forEach((t, i) => expect(oneriler(TESPIT[i]!.resim), `tuval ${i}`).toEqual(t.oneriler));
  });

  it('kırpıp ölçekleme PyTorch F.interpolate ile aynı', () => {
    R.kirp.forEach((k) => ayni(kirpOlcekle(TESPIT[0]!.resim, k.kutu), k.toplam, `kutu ${k.kutu.join(',')}`));
  });
});

describe('Kalman filtresi OpenCV ile aynı', () => {
  it.each(R.kalman.map((k) => [k.q, k.r, k] as const))('q %s, r %s', (q, r, k) => {
    let s = kalmanBaslat(k.z[0]!, r);
    k.adimlar.forEach((a, t) => {
      const on = kalmanTahmin(s, q);
      on.x.forEach((v, i) => expect(Math.abs(v - a.tahmin[i]!), `tahmin ${t}`).toBeLessThanOrEqual(1e-9));
      on.P.forEach((v, i) => expect(Math.abs(v - a.Ptahmin[i]!), `P tahmin ${t}`).toBeLessThanOrEqual(1e-9));
      const d = kalmanDuzelt(on, k.z[t + 1]!, r);
      d.x.forEach((v, i) => expect(Math.abs(v - a.duzelt[i]!), `düzelt ${t}`).toBeLessThanOrEqual(1e-9));
      d.P.forEach((v, i) => expect(Math.abs(v - a.P[i]!), `P ${t}`).toBeLessThanOrEqual(1e-9));
      d.kazanc.forEach((v, i) => expect(Math.abs(v - a.kazanc[i]!), `kazanç ${t}`).toBeLessThanOrEqual(1e-9));
      s = d;
    });
  });
});

describe('kimlik eşleme ve takip', () => {
  it('eşleme SciPy linear_sum_assignment ile aynı', () => {
    R.eslestir.forEach((e) => expect(eslestir(e.maliyet)).toEqual(e.cift));
  });

  it('boş girdi ve tek satır', () => {
    expect(eslestir([])).toEqual([]);
    expect(eslestir([[]])).toEqual([]);
    expect(eslestir([[0.3]])).toEqual([[0, 0]]);
  });

  it('gürültüsüz ve örtmesiz videoda her rakam tek kimlikle izlenir', () => {
    const kareler = takip(0, 0.5, false);
    const son = kareler.at(-1)!;
    const kimlikler = new Set(kareler.flatMap((k) => k.eslesme.map((e) => e.kimlik)));
    expect(kimlikler.size).toBe(3);
    expect(son.izler.length).toBeLessThanOrEqual(3);
  });
});
