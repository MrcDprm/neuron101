import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import TUVAL from '@/lib/goru-tuval.json';
import { baglamli, baglamliKirp, iou, kirpOlcekle, SEGMENTASYON, TESPIT } from '@/lib/goru';
import { tensor } from '@/lib/evrisimli';
import { ARKA_PLAN, birlestir, ikiAsamali, oneriSinifla, segmentasyonOlcutu, tekAsamali, tekIleri, tersEvrisim, unetIleri } from '@/lib/tespit';
import { ayni, baytlar } from './referans';

// scripts/goru_referans.py ile PyTorch'tan alınan sonuçlar: aynı ağırlıklar, float64.
interface Referans {
  oneriAg: { skor: number[]; kutu: number[]; tahmin: number[] };
  tekAg: number[][];
  unet: Record<'unet' | 'atlamasiz', { cikis: number[][]; sinif: string[] }>;
}
const R = JSON.parse(readFileSync(new URL('./veri/goru-referans.json', import.meta.url), 'utf8')) as Referans;


describe('öneri sınıflayıcısı PyTorch ile aynı', () => {
  it('ilk tuvalin bütün önerilerinde skorlar, kutu düzeltmeleri ve tahminler', () => {
    const r = TESPIT[0]!.resim;
    const sonuc = TUVAL.tespit[0]!.oneriler.map((k) => oneriSinifla(baglamliKirp(r, k as unknown as [number, number, number, number])));
    ayni(
      sonuc.flatMap((s) => s.skor),
      R.oneriAg.skor,
      'skor',
    );
    ayni(
      sonuc.flatMap((s) => s.duzeltme),
      R.oneriAg.kutu,
      'kutu',
    );
    expect(sonuc.map((s) => s.tahmin)).toEqual(R.oneriAg.tahmin);
  });

  it('iki aşamalı tespit sahnedeki tuvallerde her rakamı doğru sınıf ve IoU 0,5 ile bulur, fazla kutu bırakmaz', () => {
    TESPIT.forEach((t, i) => {
      const { adaylar, sonuc } = ikiAsamali(t.resim);
      expect(sonuc.length, `tuval ${i}`).toBe(t.gercek.length);
      t.gercek.forEach((g) => expect(sonuc.some((s) => s.sinif === g.sinif && iou(s.kutu, g.kutu) >= 0.5), `tuval ${i}, rakam ${g.sinif}`).toBe(true));
      // Sonuçtaki her kutu arka plan sayılmayan ve güveni 0,5'i geçen bir öneriden gelir.
      expect(sonuc.every((s) => adaylar[s.oneri]!.tahmin !== ARKA_PLAN && adaylar[s.oneri]!.olasilik[s.sinif]! > 0.5), `tuval ${i}`).toBe(true);
    });
    // Arka plan dalı gerçekten denenir: tuvallerin önerilerinden bazıları arka plan sayılır.
    expect(TESPIT.some((t) => ikiAsamali(t.resim).adaylar.some((a) => a.tahmin === ARKA_PLAN))).toBe(true);
  });
});

describe('öneri kutusu düzeltmesi', () => {
  // Önerilerin yarısı kalem piksellerinden çıktığı için gerçek kutunun aynısıdır, IoU 1; onları hiçbir düzeltme
  // iyileştiremez. Düzeltmenin işi tam oturmayan önerilerdir: onlarda IoU ortalaması düşmemelidir.
  it('tam oturmayan önerilerde gerçek kutuyla IoU ortalamasını düşürmez', () => {
    let [once, sonra, adet] = [0, 0, 0];
    TESPIT.forEach((t) => {
      const s = ikiAsamali(t.resim);
      const en = (k: readonly number[]) => Math.max(...t.gercek.map((g) => iou(g.kutu, k as unknown as [number, number, number, number])));
      for (const n of s.nesneler) {
        const ilk = en(s.adaylar[n.oneri]!.kutu);
        if (ilk >= 0.999) continue;
        once += ilk;
        sonra += en(n.kutu);
        adet++;
      }
    });
    expect(adet).toBeGreaterThan(5);
    expect(sonra).toBeGreaterThanOrEqual(once);
  });

  it('çevre payı kutuyu her kenarda dörtte bir büyütür; tuval dışı sıfırdır', () => {
    expect(baglamli([0, 0, 8, 8])).toEqual([-2, -2, 10, 10]);
    expect(baglamli([10, 10, 22, 26])).toEqual([7, 6, 25, 30]);
    const r = TESPIT[0]!.resim;
    // Tuvalin içindeki kutuda çevre paylı kırpıntı, büyütülmüş kutunun düz kırpıntısıdır.
    expect(baglamliKirp(r, [10, 10, 22, 26])).toEqual(kirpOlcekle(r, [7, 6, 25, 30]));
    // Köşedeki kutuda tuval dışına taşan satır ve sütunlar kağıttır, yani sıfır.
    const beyaz = { n: 48, m: 48, v: Array<number>(48 * 48).fill(255) };
    const k = baglamliKirp(beyaz, [0, 0, 8, 8]);
    expect(k[0]).toBe(0);
    expect(k[255]).toBe(1);
  });
});

describe('tek aşamalı ağ PyTorch ile aynı', () => {
  it('her tuvalde 15 × 6 × 6 ham çıktı', () => {
    TESPIT.forEach((t, i) => {
      const { cikis } = tekIleri(t.resim);
      expect([cikis.c, cikis.h, cikis.w]).toEqual([15, 6, 6]);
      ayni(cikis.v, R.tekAg[i]!, `tuval ${i}`);
    });
  });

  it('güven eşiği en güvenli hücrenin güveninde hiç kutu bırakmaz, hemen altında bir kutu bırakır; 0 olunca her hücre aday olur', () => {
    const r = TESPIT[0]!.resim;
    const enYuksek = Math.max(...tekIleri(r).hucreler.map((h) => h.guven));
    expect(tekAsamali(r, enYuksek).sonuc).toEqual([]);
    expect(tekAsamali(r, enYuksek - 1e-9).sonuc.length).toBe(1);
    expect(tekAsamali(r, 0).adaylar.length).toBe(36);
  });
});

describe('U-Net PyTorch ile aynı', () => {
  it.each(['unet', 'atlamasiz'] as const)('%s', (ad) => {
    SEGMENTASYON.forEach((s, i) => {
      const { cikis, sinif } = unetIleri(s.resim, ad === 'unet');
      expect([cikis.c, cikis.h, cikis.w]).toEqual([3, 48, 48]);
      ayni(cikis.v, R.unet[ad].cikis[i]!, `tuval ${i}`);
      expect(sinif, `tuval ${i}`).toEqual(baytlar(R.unet[ad].sinif[i]!));
    });
  });

  it('ters evrişim her pikseli 2 × 2 kareye yayar', () => {
    // Tek kanal, tek ağırlık deseni 1, 2, 3, 4 ve bias 0,5: her girdi pikseli kendi değeriyle çarpılmış deseni verir.
    const y = tersEvrisim(tensor(1, 1, 2, [1, 10]), [1, 2, 3, 4], [0.5]);
    expect([y.c, y.h, y.w]).toEqual([1, 2, 4]);
    expect(y.v).toEqual([1.5, 2.5, 10.5, 20.5, 3.5, 4.5, 30.5, 40.5]);
  });

  it('birleştirme kanalları art arda ekler', () => {
    const a = tensor(1, 1, 2, [1, 2]);
    const b = tensor(2, 1, 2, [3, 4, 5, 6]);
    expect(birlestir(a, b)).toMatchObject({ c: 3, h: 1, w: 2, v: [1, 2, 3, 4, 5, 6] });
  });

  it('ölçüt: aynı maskede doğruluk ve IoU 1; hiç olmayan sınıfın IoU değeri 1 sayılır', () => {
    const e = SEGMENTASYON[0]!.etiket;
    expect(segmentasyonOlcutu(e, e)).toEqual({ dogru: 1, iou: [1, 1, 1] });
    const tersi = e.map((c) => (c === 0 ? 1 : 0));
    const o = segmentasyonOlcutu(tersi, e);
    expect(o.iou[0]).toBe(0);
  });
});
