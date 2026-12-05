import { describe, expect, it } from 'vitest';
import { alanOf } from '@/components/sahneler/VeriSahnesi.tsx';
import { EKSEN_KAFE, EKSEN_KAFE_ON, EKSEN_PARK, KAFE, KAFE_ON, noktalarOf, PARK, yayilmis } from '@/lib/etiketsiz-veri';
import { YAZILMIS } from '@/lib/katalog';
import { varsayilanGirdi } from '@/lib/konu';
import {
  baglantiliGruplar,
  baslangic,
  belirleyenCift,
  dallar,
  dbscan,
  dirsek,
  enIyiKmeans,
  enIyiSiluet,
  enUzunBosluk,
  enYakin,
  enYalniz,
  hiyerarsik,
  kareler,
  kes,
  kmeans,
  kumeUzakligi,
  siluet,
  siluetNoktasi,
  uzaklik,
  yaprakSirasi,
  type Baglanti,
  type Birlesme,
  type Nokta,
} from '@/lib/kumeleme';
import { tohumluUretec } from '@/lib/rastgele';
import { hesapla as dbscanHesapla, uret as dbscanUret, yollarAyrildi, yollarBirlesti } from '../icerik/07-etiketsiz/dbscan/konu';
import { hesapla as etiketsizHesapla } from '../icerik/07-etiketsiz/etiketsiz-veri/konu';
import { hesapla as hiyerarsikHesapla, uret as hiyerarsikUret } from '../icerik/07-etiketsiz/hiyerarsik/konu';
import kmeansKonusu, { hesapla as kmeansHesapla } from '../icerik/07-etiketsiz/k-means/konu';
import ksecimiKonusu, { hesapla as ksecimiHesapla } from '../icerik/07-etiketsiz/k-secimi/konu';

const KAFE_N = noktalarOf(KAFE, {});
const PARK_N = noktalarOf(PARK, {});
const TOHUMLAR = Array.from({ length: 99 }, (_, i) => i + 1);

describe('eşit eksen ölçeği', () => {
  const veriKonulari = YAZILMIS.filter((y) => y.konu.unite === 'etiketsiz' && y.konu.sahne.tur === 'veri');
  it.each(veriKonulari.map((y) => [y.yol, y] as const))('%s: iki eksenin bir birimi aynı sayıda piksel', (_, { konu }) => {
    if (konu.sahne.tur !== 'veri') throw new Error('veri sahnesi değil');
    const v = konu.sahne.veri;
    const a = alanOf(v);
    expect(a.genislik / (v.xMax - v.xMin)).toBeCloseTo(a.yukseklik / (v.yMax - v.yMin), 9);
  });
  it('noktaların sürüklenebildiği sınırlar eksenlerin içinde', () => {
    for (const [k, e] of [
      [KAFE, EKSEN_KAFE],
      [KAFE_ON, EKSEN_KAFE_ON],
      [PARK, EKSEN_PARK],
    ] as const) {
      expect(k.sinir.xMin).toBeGreaterThanOrEqual(e.xMin);
      expect(k.sinir.xMax).toBeLessThanOrEqual(e.xMax);
      expect(k.sinir.yMin).toBeGreaterThanOrEqual(e.yMin);
      expect(k.sinir.yMax).toBeLessThanOrEqual(e.yMax);
    }
  });
});

describe('k-means', () => {
  it('başlangıç: rastgele seçim k ayrı nokta; aynı tohum aynı merkezler', () => {
    for (const t of TOHUMLAR) {
      for (const y of ['rastgele', 'arti'] as const) {
        const s = baslangic(KAFE_N, 4, y, t);
        expect(new Set(s).size).toBe(4);
        expect(baslangic(KAFE_N, 4, y, t)).toEqual(s);
      }
    }
  });

  it('k-means++: bütün noktalar aynı yerdeyse de durur', () => {
    const ayni: Nokta[] = Array.from({ length: 5 }, () => [3, 3] as const);
    expect(baslangic(ayni, 3, 'arti', 1)).toHaveLength(3);
    expect(kmeans(ayni, 3, 'arti', 1).kareler).toBe(0);
  });

  it('her tur: atama en yakın merkeze, merkez ortalamaya, toplam hiç artmaz, atamalar değişmeyince durur', () => {
    for (const t of TOHUMLAR) {
      for (const k of [1, 2, 3, 4]) {
        const s = kmeans(KAFE_N, k, t % 2 ? 'rastgele' : 'arti', t);
        expect(s.yakinsadi).toBe(true);
        let onceki = Infinity;
        for (const tur of s.turlar) {
          tur.atama.forEach((c, i) => expect(c).toBe(enYakin(KAFE_N[i]!, tur.once)));
          tur.sonra.forEach((m, c) => {
            const uye = KAFE_N.filter((_, i) => tur.atama[i] === c);
            if (uye.length === 0) return expect(m).toEqual(tur.once[c]);
            expect(m[0]).toBeCloseTo(uye.reduce((a, p) => a + p[0], 0) / uye.length, 12);
            expect(m[1]).toBeCloseTo(uye.reduce((a, p) => a + p[1], 0) / uye.length, 12);
          });
          expect(tur.karelerOnce).toBeLessThanOrEqual(onceki + 1e-9);
          expect(tur.karelerSonra).toBeLessThanOrEqual(tur.karelerOnce + 1e-9);
          onceki = tur.karelerSonra;
        }
        // Durduğunda bir tur daha atama yapılsa hiçbir nokta küme değiştirmez.
        expect(KAFE_N.map((p) => enYakin(p, s.merkezler))).toEqual(s.atama);
        expect(s.kareler).toBeCloseTo(kareler(KAFE_N, s.atama, s.merkezler), 12);
      }
    }
  });

  it('metindeki ölçümler: k = 3 iken 99 tohumun 17si rastgele, 5i k-means++ başlangıcında kötü çözümde kalıyor', () => {
    const en = enIyiKmeans(KAFE_N, 3, 20).kareler;
    const kotu = (y: 'rastgele' | 'arti') => TOHUMLAR.filter((t) => kmeans(KAFE_N, 3, y, t).kareler > en * (1 + 1e-9)).length;
    expect(kotu('rastgele')).toBe(17);
    expect(kotu('arti')).toBe(5);
  });

  it('varsayılan tohum iyi çözümde bitiyor ve birkaç tur sürüyor; 1. tohum rastgele başlangıçta yerel çözümde kalıyor', () => {
    const v = kmeansHesapla({});
    expect(v.iyi).toBe(true);
    expect(v.s.turlar.length).toBeGreaterThanOrEqual(3);
    expect(kmeansHesapla({ tohum: 1 }).iyi).toBe(false);
    const adimlar = kmeansKonusu.uret({ ...varsayilanGirdi(kmeansKonusu), tohum: 1 }).timeline.steps.map((s) => s.id);
    expect(adimlar[adimlar.length - 1]).toBe('yerel');
    expect(kmeansKonusu.uret(varsayilanGirdi(kmeansKonusu)).timeline.steps.at(-1)?.id).toBe('iyi');
  });
});

describe('siluet ve dirsek', () => {
  it('siluet: elle hesaplanan küçük örnek', () => {
    const p: Nokta[] = [
      [0, 0],
      [0, 2],
      [10, 0],
    ];
    const n = siluetNoktasi(p, [0, 0, 1], 0);
    expect(n.a).toBe(2);
    expect(n.b).toBe(10);
    expect(n.s).toBeCloseTo(0.8, 12);
    // Tek noktalı küme ve tek küme: 0.
    expect(siluetNoktasi(p, [0, 0, 1], 2).s).toBe(0);
    expect(siluet(p, [0, 0, 0]).ort).toBe(0);
  });

  it('siluet her noktada −1 ile 1 arasında', () => {
    for (const k of [2, 3, 4, 5, 6, 7, 8]) for (const s of siluet(KAFE_N, enIyiKmeans(KAFE_N, k).atama).s) expect(Math.abs(s)).toBeLessThanOrEqual(1);
  });

  it('dirsek: çözümlü sorudaki örnek k = 3; düz bir çizgide dirsek yok, k = 1', () => {
    expect(dirsek([200, 80, 30, 25, 22])).toBe(3);
    expect(dirsek([50, 40, 30, 20, 10])).toBe(1);
    expect(enIyiSiluet([0.2, 0.5, 0.5, 0.1])).toBe(3);
  });

  it('kafe verisinde dirsek de siluet de k = 3', () => {
    const h = ksecimiHesapla({});
    expect(h.d).toBe(3);
    expect(h.e).toBe(3);
    expect(h.W.every((w, i) => i === 0 || w <= h.W[i - 1]! + 1e-9)).toBe(true);
  });

  it('uyarıdaki ölçüm: yayılım 2,5 ve üstünde siluet k = 2, altında değil', () => {
    const g = ksecimiKonusu.girdiler[0]!;
    for (let s = g.min; s <= g.max + 1e-9; s += g.adim) {
      const h = ksecimiHesapla({ yayilim: s });
      if (s >= 2.5) expect(h.e, String(s)).toBe(2);
      else expect(h.e, String(s)).not.toBe(2);
      expect(Boolean(ksecimiKonusu.uret({ yayilim: s }).uyari)).toBe(s >= 2.5);
    }
  });

  it('yayılım 1 veriyi değiştirmez, öteki gruba ait olmayan nokta hiç kıpırdamaz', () => {
    expect(yayilmis(KAFE, 1)).toEqual(KAFE_N);
    const i = KAFE.grup.indexOf(-1);
    expect(yayilmis(KAFE, 3)[i]).toEqual(KAFE_N[i]);
  });
});

describe('etiketsiz veri', () => {
  it('bağlantılı gruplar: r büyüdükçe grup sayısı artmaz; r = 2 kafede üç grup ve bir yalnız müşteri', () => {
    let onceki = Infinity;
    for (let r = 0.5; r <= 6; r += 0.5) {
      const g = baglantiliGruplar(KAFE_N, r);
      expect(g.sayi).toBeLessThanOrEqual(onceki);
      expect(g.sirali.flat().sort((a, b) => a - b)).toEqual(KAFE_N.map((_, i) => i));
      onceki = g.sayi;
    }
    const g = baglantiliGruplar(KAFE_N, 2);
    expect(g.sirali.map((x) => x.length)).toEqual([8, 8, 8, 1]);
  });

  it('en yalnız müşteri ötekilerden uzak olan 13. müşteri', () => {
    const y = enYalniz(KAFE_N);
    expect(y.i).toBe(KAFE.grup.indexOf(-1));
    for (let i = 0; i < KAFE_N.length; i++) {
      const d = Math.min(...KAFE_N.flatMap((q, j) => (j === i ? [] : [uzaklik(KAFE_N[i]!, q)])));
      expect(d).toBeLessThanOrEqual(y.d + 1e-12);
    }
    expect(etiketsizHesapla({}).yalniz.i).toBe(12);
  });
});

describe('DBSCAN', () => {
  it('çözümlü sorudaki örnek: 1 çekirdek, 0 ve 2 sınır, 6 ve 20 gürültü', () => {
    const p: Nokta[] = [0, 1, 2, 6, 20].map((x) => [x, 0] as const);
    const d = dbscan(p, 1.5, 3);
    expect(d.cekirdek).toEqual([false, true, false, false, false]);
    expect(d.etiket).toEqual([0, 0, 0, -1, -1]);
    expect(d.kumeSayisi).toBe(1);
  });

  it('kümede her çekirdeğin ε komşuları da aynı kümede; gürültü hiçbir çekirdeğin komşusu değil', () => {
    for (const [eps, m] of [
      [16, 3],
      [12, 3],
      [25, 3],
      [16, 5],
      [10, 2],
    ] as const) {
      const d = dbscan(PARK_N, eps, m);
      PARK_N.forEach((p, i) => {
        if (d.cekirdek[i]) PARK_N.forEach((q, j) => uzaklik(p, q) <= eps && expect(d.etiket[j]).toBe(d.etiket[i]));
        if (d.etiket[i] === -1) PARK_N.forEach((q, j) => d.cekirdek[j] && expect(uzaklik(p, q)).toBeGreaterThan(eps));
      });
    }
  });

  it('uyarıdaki iddia: minPts 2 iken kümeler, aralarındaki uzaklık ε geçmeyen noktaları birleştirmekle aynı', () => {
    for (let eps = 4; eps <= 40; eps++) {
      const d = dbscan(PARK_N, eps, 2);
      for (const grup of baglantiliGruplar(PARK_N, eps).sirali) {
        const etiketler = new Set(grup.map((i) => d.etiket[i]));
        expect(etiketler.size, String(eps)).toBe(1);
        expect([...etiketler][0] === -1, String(eps)).toBe(grup.length === 1);
      }
    }
  });

  it('ipucundaki ölçümler: yol üstü aralıklar 6,3 ile 12,2 metre, yollar arası en az 24 metre; minPts 3 iken ε 13 ile 24 arasında iki yol ayrılıyor', () => {
    const ardisik = [0, 15].flatMap((b) => Array.from({ length: 14 }, (_, i) => uzaklik(PARK_N[b + i]!, PARK_N[b + i + 1]!)));
    expect(Math.min(...ardisik)).toBeCloseTo(6.3, 1);
    expect(Math.max(...ardisik)).toBeCloseTo(12.2, 1);
    let ab = Infinity;
    for (let i = 0; i < 15; i++) for (let j = 15; j < 30; j++) ab = Math.min(ab, uzaklik(PARK_N[i]!, PARK_N[j]!));
    expect(Math.round(ab)).toBe(24);
    for (let eps = 4; eps <= 40; eps++) expect(yollarAyrildi(dbscan(PARK_N, eps, 3).etiket), String(eps)).toBe(eps >= 13 && eps <= 24);
    expect(PARK.grup.slice(30)).toEqual([-1, -1, -1]);
  });

  it('varsayılan girdi: iki yol ayrılıyor, k-means birkaç noktayı öteki yola atıyor, anlatılan nokta çekirdek', () => {
    const h = dbscanHesapla({});
    expect(yollarAyrildi(h.d.etiket)).toBe(true);
    expect(h.yanlis).toBeGreaterThan(0);
    expect(h.tur).toBe('cekirdek');
    expect(dbscanHesapla({ nokta: 31 }).tur).toBe('gurultu');
    expect(dbscanHesapla({ nokta: 1 }).tur).toBe('sinir');
  });

  it('tek küme adımı yalnızca iki yol aynı kümeye düşünce seçilir; tek küme bir yol parçasıysa çok küme adımı gelir', () => {
    const son = (g: Record<string, number>) => dbscanUret(g).timeline.steps.at(-1)!.id;
    expect(yollarBirlesti(dbscan(PARK_N, 30, 3).etiket)).toBe(true);
    expect(son({ eps: 30 })).toBe('tek');
    const parcalar: Record<string, number>[] = [{ minPts: 4 }, { eps: 9 }, { eps: 17, minPts: 5 }];
    for (const g of parcalar) {
      const h = dbscanHesapla(g);
      expect(h.d.kumeSayisi, JSON.stringify(g)).toBe(1);
      expect(yollarBirlesti(h.d.etiket), JSON.stringify(g)).toBe(false);
      expect(son(g), JSON.stringify(g)).toBe('cok');
    }
  });
});

describe('hiyerarşik kümeleme', () => {
  const BAGLANTILAR: readonly Baglanti[] = ['tek', 'tam', 'ortalama'];
  // Kafe verisi, konunun on müşterisi ve tamsayı koordinatlı rastgele kümeler. Tamsayı koordinatlarda eşit uzaklıklar
  // sık çıkar; eşitlik kuralı da böylece denenir.
  const KUMELER: readonly (readonly Nokta[])[] = [
    KAFE_N,
    noktalarOf(KAFE_ON, {}),
    ...TOHUMLAR.slice(0, 30).map((t) => {
      const u = tohumluUretec(t);
      return Array.from({ length: u.tamsayi(1, 12) }, (): Nokta => [u.tamsayi(0, 20), u.tamsayi(0, 10)]);
    }),
  ];
  const durumlar = KUMELER.flatMap((p) => BAGLANTILAR.map((t) => ({ p, t, b: hiyerarsik(p, t) })));
  // İlk s birleşmeden sonra ayakta kalan kümeler, kimlikleriyle.
  const ayaktakiler = (n: number, b: readonly Birlesme[], s: number) => {
    const kumeler = new Map<number, readonly number[]>(Array.from({ length: n }, (_, i) => [i, [i]]));
    b.slice(0, s).forEach((m, t) => {
      kumeler.delete(m.a);
      kumeler.delete(m.b);
      kumeler.set(n + t, m.uyeler);
    });
    return kumeler;
  };

  it('çözümlü sorudaki örnek: tek bağlantıda dallar 1, 3 ve 5; tam bağlantıda 1, 4 ve 9', () => {
    const P: Nokta[] = [
      [1, 0],
      [2, 0],
      [5, 0],
      [10, 0],
    ];
    const tek = hiyerarsik(P, 'tek');
    expect(tek.map((m) => m.h)).toEqual([1, 3, 5]);
    expect(tek.map((m) => [m.a, m.b])).toEqual([
      [0, 1],
      [4, 2],
      [5, 3],
    ]);
    expect(hiyerarsik(P, 'tam').map((m) => m.h)).toEqual([1, 4, 9]);
    const ortalama = hiyerarsik(P, 'ortalama').map((m) => m.h);
    expect(ortalama[1]).toBeCloseTo(3.5, 12);
    expect(ortalama[2]).toBeCloseTo(22 / 3, 12);
  });

  it('her birleşme o anki en yakın iki küme, eşitlikte listede önce gelen; yükseklikler azalmaz; n − 1 birleşme', () => {
    const artan = (u: number, v: number) => u - v;
    for (const { p, t, b } of durumlar) {
      expect(b).toHaveLength(p.length - 1);
      b.forEach((m, s) => {
        const kumeler = ayaktakiler(p.length, b, s);
        const [A, B] = [kumeler.get(m.a)!, kumeler.get(m.b)!];
        // Map ekleme sırasını korur: ayaktaki kümeler, hiyerarsik'in listesiyle aynı sırada.
        const ayakta = [...kumeler.entries()];
        const ciftler = ayakta.flatMap(([x, X], i) => ayakta.slice(i + 1).map(([y, Y]) => ({ x, y, h: kumeUzakligi(p, X, Y, t) })));
        const enKucuk = Math.min(...ciftler.map((c) => c.h));
        const ilk = ciftler.find((c) => c.h <= enKucuk + 1e-9)!;
        expect([m.a, m.b].sort(artan), t).toEqual([ilk.x, ilk.y].sort(artan));
        expect(m.h, t).toBeCloseTo(kumeUzakligi(p, A, B, t), 12);
        expect(m.h, t).toBeCloseTo(enKucuk, 9);
        expect(m.uyeler).toEqual([...A, ...B]);
        expect(A[0]).toBeLessThan(B[0]!);
        if (s > 0) expect(m.h, t).toBeGreaterThanOrEqual(b[s - 1]!.h - 1e-9);
      });
    }
  });

  it('tek bağlantının yükseklikleri en küçük kapsayan ağacın kenarları', () => {
    for (const { p, t, b } of durumlar) {
      if (t !== 'tek') continue;
      // Prim: ağaca her adımda ağaca en yakın nokta eklenir.
      const agacta = p.map((_, i) => i === 0);
      const enYakinUzaklik = p.map((q) => uzaklik(p[0]!, q));
      const kenarlar: number[] = [];
      for (let s = 1; s < p.length; s++) {
        let j = -1;
        for (let i = 0; i < p.length; i++) if (!agacta[i] && (j < 0 || enYakinUzaklik[i]! < enYakinUzaklik[j]!)) j = i;
        agacta[j] = true;
        kenarlar.push(enYakinUzaklik[j]!);
        for (let i = 0; i < p.length; i++) enYakinUzaklik[i] = Math.min(enYakinUzaklik[i]!, uzaklik(p[i]!, p[j]!));
      }
      kenarlar.sort((x, y) => x - y);
      b.forEach((m, s) => expect(m.h).toBeCloseTo(kenarlar[s]!, 12));
    }
  });

  it('kesim: k küme ayaktaki kümelerle aynı, yaprak sırasında soldan sağa numaralı; her küme yapraklarda yan yana', () => {
    for (const { p, b } of durumlar) {
      const n = p.length;
      const sira = yaprakSirasi(n, b);
      expect([...sira].sort((x, y) => x - y)).toEqual(p.map((_, i) => i));
      for (const m of b) {
        const yer = m.uyeler.map((i) => sira.indexOf(i));
        expect(Math.max(...yer) - Math.min(...yer)).toBe(m.uyeler.length - 1);
      }
      for (let k = 1; k <= n; k++) {
        const etiket = kes(n, b, k);
        const kumeler = [...ayaktakiler(n, b, n - k).values()];
        expect(kumeler.map((X) => new Set(X.map((i) => etiket[i])).size)).toEqual(kumeler.map(() => 1));
        expect(new Set(etiket).size).toBe(k);
        expect([...new Set(sira.map((i) => etiket[i]))]).toEqual(Array.from({ length: k }, (_, c) => c));
      }
    }
  });

  it('en uzun boşluk: art arda iki yükseklik arasındaki en büyük fark; eşitlikte alttaki seçilir, fark yoksa boşluk yok', () => {
    for (const { b } of durumlar) {
      const { m, alt, ust } = enUzunBosluk(b);
      if (b.length < 2 || b.every((x, s) => s === 0 || x.h - b[s - 1]!.h <= 1e-9)) {
        expect(m).toBe(0);
        continue;
      }
      expect([alt, ust]).toEqual([b[m - 1]!.h, b[m]!.h]);
      for (let s = 0; s + 1 < b.length; s++) {
        const f = b[s + 1]!.h - b[s]!.h;
        if (s + 1 < m) expect(f).toBeLessThan(ust - alt);
        else expect(f).toBeLessThanOrEqual(ust - alt + 1e-9);
      }
    }
    // Yükseklikler 1, 2 ve 3: iki boşluk da 1 uzunluğunda, alttaki seçilir.
    expect(enUzunBosluk(hiyerarsik([[0, 0], [1, 0], [3, 0], [6, 0]], 'tek'))).toEqual({ m: 1, alt: 1, ust: 2 });
    // Eşit aralıklı noktalarda tek bağlantının bütün birleşmeleri aynı yükseklikte; üst üste noktalarda hepsi 0.
    expect(enUzunBosluk(hiyerarsik([[0, 0], [1, 1], [2, 2], [3, 3]], 'tek')).m).toBe(0);
    expect(enUzunBosluk(hiyerarsik([[5, 5], [5, 5], [5, 5]], 'ortalama')).m).toBe(0);
  });

  it('dallar: çocuklar dalın altında, ilk küme solda; bir kümenin yeri çocuklarının ortası', () => {
    for (const { p, b } of durumlar) {
      const n = p.length;
      const sira = yaprakSirasi(n, b);
      const d = dallar(n, b);
      const yer = (id: number): [number, number] => (id < n ? [sira.indexOf(id), 0] : [(d[id - n]!.x0 + d[id - n]!.x1) / 2, b[id - n]!.h]);
      d.forEach((x, s) => {
        expect([x.x0, x.y0]).toEqual(yer(b[s]!.a));
        expect([x.x1, x.y1]).toEqual(yer(b[s]!.b));
        expect(x.x0).toBeLessThan(x.x1);
        expect(Math.max(x.y0, x.y1)).toBeLessThanOrEqual(x.h);
      });
    }
  });

  it('belirleyen çift: tek ve tam bağlantıda iki kümenin uzaklığını veren iki üye', () => {
    for (const { p, t, b } of durumlar) {
      if (t === 'ortalama' || b.length === 0) continue;
      const kok = b.at(-1)!;
      const kumeler = ayaktakiler(p.length, b, b.length - 1);
      const [A, B] = [kumeler.get(kok.a)!, kumeler.get(kok.b)!];
      const [i, j] = belirleyenCift(p, A, B, t);
      expect(A).toContain(i);
      expect(B).toContain(j);
      expect(uzaklik(p[i]!, p[j]!)).toBe(kok.h);
    }
  });

  it('uyarılar: kesim eşit yüksekliklere düşünce eşitlik, en uzun boşluk dörtten çok küme önerince renk', () => {
    expect(hiyerarsikUret({}).uyari).toBeUndefined();
    // Ortalama bağlantıda A müşterisi (0, 6) noktasına sürüklenince en uzun boşluk beş küme öneriyor.
    expect(hiyerarsikHesapla({ hx0: 0, hy0: 6 }).kd).toBe(5);
    expect(hiyerarsikUret({ hx0: 0, hy0: 6 }).uyari).toBe('renk');
    // Tek bağlantıda A (4, 5) noktasındayken üç küme bırakan kesimin iki yanındaki birleşmeler aynı yükseklikte.
    expect(hiyerarsikUret({ baglanti: 1, hx0: 4, hy0: 5 }).uyari).toBe('esit');
  });

  it('boşluk yoksa öneri yok: bütün birleşmeler aynı yükseklikteyse kesim k kümede kalır, renk uyarısı çıkmaz', () => {
    // Müşteriler 2 aralıkla tek sırada, tek bağlantı; ya da hepsi aynı noktada.
    const sira = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [[`hx${i}`, 2 * i], [`hy${i}`, 5]]).flat());
    const ayniYer = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [[`hx${i}`, 5], [`hy${i}`, 5]]).flat());
    for (const g of [{ ...sira, baglanti: 1 }, { ...ayniYer, baglanti: 3 }]) {
      for (const k of [1, 2, 3, 4]) {
        const h = hiyerarsikHesapla({ ...g, k });
        expect(h.kd).toBe(0);
        expect(h.etiketD).toEqual(h.etiket);
        const u = hiyerarsikUret({ ...g, k });
        expect(u.timeline.steps.map((s) => s.id)).toContain('bosluk-yok');
        // k = 1'de kesim kökün üstünde, eşitliğe düşmez; öteki k'larda kesim eşit yüksekliklerin arasında.
        expect(u.uyari).toBe(k === 1 ? undefined : 'esit');
      }
    }
  });
});
