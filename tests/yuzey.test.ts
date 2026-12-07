import { resolveStates } from '@root101/cekirdek';
import { describe, expect, it } from 'vitest';
import { BOLGE, ESIKLER, geriHx, geriHy, HARITA, hx, hy, SAHNE, yuzeyYerlesimi } from '@/components/sahneler/YuzeySahnesi.tsx';
import { donusumOf } from '@/lib/donusum';
import { YAZILMIS } from '@/lib/katalog';
import { varsayilanGirdi } from '@/lib/konu';
import { sahneVerisi } from '@/lib/sahne';
import { tohumluUretec } from '@/lib/rastgele';
import { ALAN, alanaSigdir, tepeNoktasi, YUZEY_ADLARI, yukseklik, type YuzeyAdi } from '@/lib/yuzey';
import { bantlar, yuzeyVerisi } from '@/lib/yuzey-bant';
import { etiketMetinleri } from './etiket-metinleri';

const N = 200;
const izgara = (ad: YuzeyAdi) =>
  Array.from({ length: N + 1 }, (_, j) =>
    Array.from({ length: N + 1 }, (_, i) => yukseklik(ad, ALAN.min + ((ALAN.max - ALAN.min) * i) / N, ALAN.min + ((ALAN.max - ALAN.min) * j) / N)),
  );

// Izgaradaki yerel tepeler: sekiz komşusunun hepsinden yüksek olan iç noktalar.
function yerelTepeler(ad: YuzeyAdi) {
  const z = izgara(ad);
  const tepeler: { x: number; y: number; deger: number }[] = [];
  for (let j = 1; j < N; j++) {
    for (let i = 1; i < N; i++) {
      const d = z[j]?.[i] ?? 0;
      let en = true;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && (z[j + dj]?.[i + di] ?? 0) >= d) en = false;
      if (en) tepeler.push({ x: ALAN.min + ((ALAN.max - ALAN.min) * i) / N, y: ALAN.min + ((ALAN.max - ALAN.min) * j) / N, deger: d });
    }
  }
  return tepeler;
}

describe('yüzeyler', () => {
  it.each(YUZEY_ADLARI)('%s: değerler 0 ile 1 arasında, en yüksek nokta tam 1', (ad) => {
    const t = tepeNoktasi(ad);
    expect(yukseklik(ad, t.x, t.y)).toBeCloseTo(1, 12);
    const hepsi = izgara(ad).flat();
    expect(Math.max(...hepsi)).toBeLessThanOrEqual(1 + 1e-12);
    expect(Math.min(...hepsi)).toBeGreaterThanOrEqual(0);
  });

  it.each(YUZEY_ADLARI)('%s: tepenin hemen çevresi tepeden alçak, yani tepe ızgara noktasıyla sınırlı değil', (ad) => {
    // Bu test, en yüksek noktanın ızgaradan sonra inceltilerek bulunduğunu denetler. İnceltme olmasaydı tepe bir
    // ızgara noktasında kalırdı ve iki tepeli yüzeyde gerçek en yüksek değer 1'i aşardı.
    const t = tepeNoktasi(ad);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      expect(yukseklik(ad, t.x + 1e-4 * Math.cos(a), t.y + 1e-4 * Math.sin(a))).toBeLessThanOrEqual(1);
    }
  });

  it('iki tepeli yüzeyin tepesi ızgara noktasında değil, iki tepenin etkisiyle kaymış yerde', () => {
    const t = tepeNoktasi('iki');
    expect(t.x).toBeCloseTo(-2.982, 3);
    expect(t.y).toBeCloseTo(2.485, 3);
  });

  it("tohumlu rastgele noktalarda hiçbir değer 1'i aşmaz", () => {
    const r = tohumluUretec(11);
    for (const ad of YUZEY_ADLARI) {
      for (let k = 0; k < 20000; k++) {
        const d = yukseklik(ad, ALAN.min + 10 * r.sayi(), ALAN.min + 10 * r.sayi());
        expect(d).toBeLessThanOrEqual(1);
      }
    }
  });

  it('tek tepeli yüzeyde tek bir yerel tepe var', () => {
    expect(yerelTepeler('tek')).toHaveLength(1);
  });

  it('iki tepeli yüzeyde alçak tepe merkeze daha yakın', () => {
    const [alcak, yuksek] = [...yerelTepeler('iki')].sort((a, b) => a.deger - b.deger);
    expect(yuksek?.deger).toBeCloseTo(1, 3);
    expect(alcak?.deger).toBeLessThan(0.8);
    expect(Math.hypot(alcak?.x ?? 9, alcak?.y ?? 9)).toBeLessThan(Math.hypot(yuksek?.x ?? 0, yuksek?.y ?? 0));
  });

  it('çok tepeli yüzeyde 25 yerel tepe var, en yükseği (2, −2) noktasında', () => {
    const tepeler = yerelTepeler('cok');
    expect(tepeler).toHaveLength(25);
    const t = tepeNoktasi('cok');
    expect(t.x).toBeCloseTo(2, 3);
    expect(t.y).toBeCloseTo(-2, 3);
  });

  it('alanın dışına çıkan koordinat sınıra çekilir', () => {
    expect(alanaSigdir(7)).toBe(ALAN.max);
    expect(alanaSigdir(-6)).toBe(ALAN.min);
    expect(alanaSigdir(1.25)).toBe(1.25);
  });
});

// Bir yoldaki bütün noktalar.
const noktalarOf = (d: string) => [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
const halkalarOf = (d: string) => d.split('Z').filter(Boolean).map(noktalarOf);

// Işın yöntemi: noktadan sağa giden ışın çokgenin kenarlarını tek sayıda keserse nokta içeridedir.
function icindeMi(p: { x: number; y: number }, halka: readonly { x: number; y: number }[]): boolean {
  let ic = false;
  for (let i = 0, j = halka.length - 1; i < halka.length; j = i++) {
    const a = halka[i] ?? p;
    const b = halka[j] ?? p;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) ic = !ic;
  }
  return ic;
}

describe('eş yükselti bantları', () => {
  it.each(YUZEY_ADLARI)('%s: her eşiğe bir kapalı yol, noktalar haritanın içinde ya da kenarında', (ad) => {
    const yollar = bantlar(ad);
    expect(yollar).toHaveLength(ESIKLER.length);
    const pay = (HARITA.boy / 60) * 0.6;
    for (const d of yollar) {
      expect(d).toMatch(/^M.*Z$/);
      for (const p of noktalarOf(d)) {
        expect(p.x).toBeGreaterThanOrEqual(HARITA.x - pay);
        expect(p.x).toBeLessThanOrEqual(HARITA.x + HARITA.boy + pay);
        expect(p.y).toBeGreaterThanOrEqual(HARITA.y - pay);
        expect(p.y).toBeLessThanOrEqual(HARITA.y + HARITA.boy + pay);
      }
    }
  });

  it.each(YUZEY_ADLARI)('%s: haritanın içindeki her yol noktasında yükseklik bandın eşiğine eşit', (ad) => {
    // Izgara ile yüzey arasındaki eşleme yarım hücre kaysaydı sapma 0,1'i geçerdi; doğru eşlemede 0,01 civarı.
    const kenar = HARITA.boy / 60;
    bantlar(ad).forEach((d, k) => {
      const ic = noktalarOf(d).filter(
        (p) => p.x > HARITA.x + kenar && p.x < HARITA.x + HARITA.boy - kenar && p.y > HARITA.y + kenar && p.y < HARITA.y + HARITA.boy - kenar,
      );
      for (const p of ic) expect(Math.abs(yukseklik(ad, geriHx(p.x), geriHy(p.y)) - (ESIKLER[k] ?? 0))).toBeLessThan(0.02);
    });
  });

  it('en üst bant en yüksek noktayı çevreler', () => {
    for (const ad of YUZEY_ADLARI) {
      const t = tepeNoktasi(ad);
      const ust = noktalarOf(bantlar(ad).at(-1) ?? '');
      const yakin = ust.filter((p) => Math.hypot(p.x - hx(t.x), p.y - hy(t.y)) < 40);
      expect(yakin.length, ad).toBeGreaterThan(0);
      expect(Math.min(...yakin.map((p) => p.x))).toBeLessThan(hx(t.x));
      expect(Math.max(...yakin.map((p) => p.x))).toBeGreaterThan(hx(t.x));
      expect(Math.min(...yakin.map((p) => p.y))).toBeLessThan(hy(t.y));
      expect(Math.max(...yakin.map((p) => p.y))).toBeGreaterThan(hy(t.y));
    }
  });

  it('bant bir eşiğin üstündeki noktayı içerir, altındakini içermez', () => {
    const t = tepeNoktasi('iki');
    const tepe = { x: hx(t.x), y: hy(t.y) };
    expect(halkalarOf(bantlar('iki').at(-1) ?? '').some((h) => icindeMi(tepe, h))).toBe(true);
    // İki tepeli yüzeyde alçak tepenin zirvesi en üst eşiğin altında kalır: o bölgede en üst bant yolu yoktur.
    const alcak = yerelTepeler('iki').sort((a, b) => a.deger - b.deger)[0] ?? { x: 0, y: 0, deger: 0 };
    const ust = noktalarOf(bantlar('iki').at(-1) ?? '');
    expect(alcak.deger).toBeLessThan(ESIKLER.at(-1) ?? 1);
    expect(ust.every((p) => Math.hypot(p.x - hx(alcak.x), p.y - hy(alcak.y)) > 40)).toBe(true);
  });
});

describe('yüzey sahnesi', () => {
  const icinde = (a: { x: number; y: number; genislik: number; yukseklik: number }) =>
    a.x >= 0 && a.y >= 0 && a.x + a.genislik <= SAHNE.genislik && a.y + a.yukseklik <= SAHNE.yukseklik;
  const ayrik = (a: { x: number; y: number; genislik: number; yukseklik: number }, b: typeof a) =>
    a.x + a.genislik <= b.x || b.x + b.genislik <= a.x || a.y + a.yukseklik <= b.y || b.y + b.yukseklik <= a.y;

  it('harita ve sağdaki bölgeler sahnenin içinde ve birbirinden ayrı', () => {
    const harita = { x: HARITA.x, y: HARITA.y, genislik: HARITA.boy, yukseklik: HARITA.boy };
    const bolgeler = [harita, ...Object.values(BOLGE)];
    for (const b of bolgeler) expect(icinde(b)).toBe(true);
    for (let i = 0; i < bolgeler.length; i++) {
      for (let j = i + 1; j < bolgeler.length; j++) expect(ayrik(bolgeler[i] ?? harita, bolgeler[j] ?? harita)).toBe(true);
    }
  });

  it('yüzey koordinatı ile sahne pikseli arasındaki çeviri geri alınabilir; y yukarı doğru artar', () => {
    expect(hx(ALAN.min)).toBe(HARITA.x);
    expect(hy(ALAN.max)).toBe(HARITA.y);
    expect(hy(1)).toBeLessThan(hy(0));
    for (const v of [-5, -1.3, 0, 2.7, 5]) {
      expect(geriHx(hx(v))).toBeCloseTo(v, 12);
      expect(geriHy(hy(v))).toBeCloseTo(v, 12);
    }
  });

  it('tutamaç dönüşümü yüzey koordinatıyla çalışır', () => {
    const veri = sahneVerisi({ tur: 'yuzey', yuzeyler: ['tek'] });
    const d = donusumOf(veri);
    expect(d).not.toBeNull();
    const p = d?.ileri({ x: 1.5, y: -2 }) ?? { x: 0, y: 0 };
    expect(p).toEqual({ x: hx(1.5), y: hy(-2) });
    const g = d?.geri(p.x, p.y) ?? { x: 0, y: 0 };
    expect(g.x).toBeCloseTo(1.5, 12);
    expect(g.y).toBeCloseTo(-2, 12);
  });

  it('karede seçilen yüzey çizilir; seçilmemişse ilk yüzey', () => {
    const veri = yuzeyVerisi(['tek', 'cok']);
    const bos = yuzeyYerlesimi(veri, {}, {}, {}, 'tr');
    expect(bos.cizim).toBe(veri.tek);
    expect(bos.isaret).toBeNull();
    const cok = yuzeyYerlesimi(veri, { yuzey: { ad: 'cok' }, tepe: {} }, {}, {}, 'tr');
    expect(cok.cizim).toBe(veri.cok);
    expect(cok.isaret?.x).toBeCloseTo(hx(2), 3);
  });

  it('konunun yüzeyleri arasında olmayan ad başka bir yüzeye düşmez, sahneyi çökertmez', () => {
    const veri = yuzeyVerisi(['tek']);
    for (const ad of ['cok', 'constructor', 'toString']) {
      const y = yuzeyYerlesimi(veri, { yuzey: { ad }, tepe: {} }, {}, {}, 'tr');
      expect(y.cizim, ad).toBeNull();
      expect(y.isaret, ad).toBeNull();
    }
  });

  it('haritanın dışındaki ajan, iz ve en iyi nokta kenara çekilir', () => {
    const y = yuzeyYerlesimi(yuzeyVerisi(['tek']), { 'ajan-0': { x: 8, y: -7 }, 'iz-0': { x1: -9, y1: 0, x2: 0, y2: 9 }, 'en-iyi': { x: 6, y: 6 } }, {}, {}, 'tr');
    expect(y.ajanlar[0]).toMatchObject({ x: hx(ALAN.max), y: hy(ALAN.min) });
    expect(y.izler[0]).toMatchObject({ x1: hx(ALAN.min), y2: hy(ALAN.max) });
    expect(y.enIyi).toMatchObject({ x: hx(ALAN.max), y: hy(ALAN.max) });
  });

  it('grafikte n eksik ya da küçükse noktalar kutudan taşmaz; sıra numarası aynı iki nokta ayrı anahtar taşır', () => {
    const y = yuzeyYerlesimi(yuzeyVerisi(['tek']), { grafik: {}, 'nokta-a': { i: 5, deger: 0.5 }, 'nokta-b': { deger: 0.2 }, 'nokta-c': { deger: 0.3 } }, {}, {}, 'tr');
    const g = BOLGE.grafik;
    for (const p of y.noktalar) {
      expect(p.x).toBeGreaterThanOrEqual(g.x);
      expect(p.x).toBeLessThanOrEqual(g.x + g.genislik);
    }
    expect(new Set(y.noktalar.map((p) => p.id)).size).toBe(3);
  });

  it('ajan, iz, en iyi nokta, grafik ve yazılar yerleşir', () => {
    const y = yuzeyYerlesimi(
      yuzeyVerisi(['tek']),
      {
        'ajan-0': { x: 1, y: 2, renk: 'rota', vurgu: 1 },
        'iz-0': { x1: 0, y1: 0, x2: 1, y2: 2 },
        'en-iyi': { x: 1, y: 2, opacity: 0.5 },
        grafik: { n: 10 },
        'nokta-1': { i: 10, deger: 1 },
        'nokta-0': { i: 0, deger: 0 },
        'yazi-tur': { x: 350, y: 230, etiket: 'tur' },
        'yazi-bos': { x: 350, y: 250, etiket: 'yok' },
      },
      { tur: 'Tur {tur}' },
      { tur: 4 },
      'tr',
    );
    expect(y.ajanlar).toEqual([{ id: 'ajan-0', x: hx(1), y: hy(2), renk: expect.any(String), vurgu: true, opak: 1 }]);
    expect(y.izler[0]).toMatchObject({ x1: hx(0), y1: hy(0), x2: hx(1), y2: hy(2) });
    expect(y.enIyi).toEqual({ x: hx(1), y: hy(2), opak: 0.5 });
    expect(y.noktalar.map((p) => p.id)).toEqual(['nokta-0', 'nokta-1']);
    const g = BOLGE.grafik;
    for (const p of y.noktalar) {
      expect(p.x).toBeGreaterThan(g.x);
      expect(p.x).toBeLessThan(g.x + g.genislik);
      expect(p.y).toBeGreaterThan(g.y + 20);
      expect(p.y).toBeLessThan(g.y + g.yukseklik);
    }
    expect(y.yazilar).toEqual([{ id: 'yazi-tur', x: 350, y: 230, isaret: null, metin: 'Tur 4', opak: 1 }]);
  });
});

const yuzeyKonulari = YAZILMIS.flatMap((y) => (y.konu.sahne.tur === 'yuzey' ? [{ ...y, yuzeyler: y.konu.sahne.yuzeyler }] : []));

describe.each(yuzeyKonulari.map((y) => [y.yol, y] as const))('%s yüzey sahnesi', (_, { konu, klasor, yuzeyler }) => {
  const girdiler = [varsayilanGirdi(konu)];
  for (const g of konu.girdiler) {
    for (let k = 0; k <= 4; k++) girdiler.push({ ...varsayilanGirdi(konu), [g.id]: g.min + ((g.max - g.min) * k) / 4 });
  }
  const etiketler = etiketMetinleri(klasor);
  const veri = yuzeyVerisi(yuzeyler);

  it('her karede yüzey konunun yüzeylerinden biri, ajanlar alanın içinde, yazılar sağdaki bölgeye sığar', () => {
    const b = BOLGE.yazi;
    for (const girdi of girdiler) {
      resolveStates(konu.uret(girdi).timeline).forEach((d, i) => {
        const yer = `girdi ${JSON.stringify(girdi)}, adım ${i + 1}`;
        const ad = d['yuzey']?.['ad'];
        expect(yuzeyler as readonly unknown[], yer).toContain(ad);
        // Tahmin noktaları gri kurtta liderin öbür yanına, alanın dışına düşebilir; sahne onları kenara çeker.
        for (const [id, e] of Object.entries(d)) {
          if (!(id.startsWith('ajan-') || id === 'en-iyi') || id.startsWith('ajan-tahmin-')) continue;
          for (const eksen of ['x', 'y']) {
            const v = e[eksen];
            expect(typeof v, `${yer}, ${id}`).toBe('number');
            expect(Math.abs(v as number), `${yer}, ${id}`).toBeLessThanOrEqual(ALAN.max);
          }
        }
        const y = yuzeyYerlesimi(veri, d, etiketler, { ...d['deger'], ...d['hesap'] }, 'tr');
        const kutular = y.yazilar.map((t) => ({ id: t.id, x: t.x, y: t.y - 15, genislik: t.metin.length * 15 * 0.62, yukseklik: 15 * 1.3 }));
        for (const k of kutular) {
          expect(k.x, `${yer}, ${k.id}`).toBeGreaterThanOrEqual(b.x);
          expect(k.x + k.genislik, `${yer}, ${k.id}`).toBeLessThanOrEqual(b.x + b.genislik);
          expect(k.y, `${yer}, ${k.id}`).toBeGreaterThanOrEqual(b.y);
          expect(k.y + k.yukseklik, `${yer}, ${k.id}`).toBeLessThanOrEqual(b.y + b.yukseklik);
        }
        for (let p = 0; p < kutular.length; p++) {
          for (let q = p + 1; q < kutular.length; q++) {
            const [m, n] = [kutular[p], kutular[q]];
            if (m && n) expect(m.y + m.yukseklik <= n.y || n.y + n.yukseklik <= m.y, `${yer}, ${m.id} ${n.id}`).toBe(true);
          }
        }
      });
    }
  });
});
