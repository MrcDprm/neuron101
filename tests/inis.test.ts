import { resolveStates } from '@root101/cekirdek';
import { describe, expect, it } from 'vitest';
import { BOLGE, CUKUR_ESIKLERI, geriHx, geriHy, HARITA, hx, hy, YAZI_ISARETI, yuzeyYerlesimi } from '@/components/sahneler/YuzeySahnesi.tsx';
import { ADAM, inis, iraksadiMi, izCizgileri, kayipOf, konumOf, RMSPROP, sonOrtalama } from '@/lib/inis-yontemleri';
import { VADI, VADI_BASLANGIC, vadiGradyani, vadiKaybi } from '@/lib/vadi';
import { bantlar, yuzeyVerisi } from '@/lib/yuzey-bant';
import adamKonusu, { hesapla as adamHesapla } from '../icerik/08-derin-egitim/adam/konu';
import momentumKonusu, { gdGidisi, hesapla as momentumHesapla, sonuc as momentumSonucu } from '../icerik/08-derin-egitim/momentum/konu';
import planKonusu, { hesapla as planHesapla, planOrani, sonuc as planSonucu } from '../icerik/08-derin-egitim/ogrenme-orani-plani/konu';

const varsayilan = (konu: { girdiler: readonly { id: string; varsayilan: number }[] }) => Object.fromEntries(konu.girdiler.map((g) => [g.id, g.varsayilan]));

describe('kayıp vadisi', () => {
  it('dipte kayıp ve gradyan sıfır; w₂ yönü w₁ yönünden 20 kat dik', () => {
    expect(vadiKaybi(VADI.dip.x, VADI.dip.y)).toBe(0);
    expect(vadiGradyani(VADI.dip.x, VADI.dip.y)).toEqual({ x: 0, y: 0 });
    expect(VADI.b / VADI.a).toBe(20);
  });

  it('gradyan kaybın sayısal türeviyle aynı', () => {
    const h = 1e-6;
    for (const [x, y] of [[-4, 2.5], [0, 0], [2.2, -3.1]] as const) {
      const g = vadiGradyani(x, y);
      expect(g.x).toBeCloseTo((vadiKaybi(x + h, y) - vadiKaybi(x - h, y)) / (2 * h), 5);
      expect(g.y).toBeCloseTo((vadiKaybi(x, y + h) - vadiKaybi(x, y - h)) / (2 * h), 5);
    }
  });
});

describe('iniş yöntemleri', () => {
  const g0 = vadiGradyani(VADI_BASLANGIC.x, VADI_BASLANGIC.y);

  it('gradyan inişinin adımı oran çarpı gradyan', () => {
    const a = inis('gd', { oran: 0.3, adimSayisi: 1 }).adimlar[0];
    expect(a?.adim.x).toBeCloseTo(-0.3 * g0.x, 12);
    expect(a?.adim.y).toBeCloseTo(-0.3 * g0.y, 12);
    expect(a?.kayip).toBeCloseTo(vadiKaybi(a?.konum.x ?? 0, a?.konum.y ?? 0), 12);
  });

  it('momentumun ilk adımı gradyan inişininkiyle aynı, sonra hız birikir', () => {
    const gd = inis('gd', { oran: 0.1, adimSayisi: 3 });
    const mom = inis('momentum', { oran: 0.1, adimSayisi: 3, beta: 0.9 });
    expect(mom.adimlar[0]?.konum).toEqual(gd.adimlar[0]?.konum);
    // w₁ yönünde gradyan hep aynı işaretli: hız her adımda büyür.
    const v = mom.adimlar.map((a) => Math.abs(a.hafiza['v']?.x ?? 0));
    expect(v[1]).toBeGreaterThan(v[0] ?? 0);
    expect(v[2]).toBeGreaterThan(v[1] ?? 0);
  });

  it('β sıfırken momentum gradyan inişiyle aynı izi verir', () => {
    const gd = inis('gd', { oran: 0.3, adimSayisi: 20 });
    const mom = inis('momentum', { oran: 0.3, adimSayisi: 20, beta: 0 });
    expect(mom.adimlar.map((a) => a.konum)).toEqual(gd.adimlar.map((a) => a.konum));
  });

  it('RMSProp ilk adımda iki ağırlığı da η / √(1 − ρ) kadar iter', () => {
    const a = inis('rmsprop', { oran: 0.2, adimSayisi: 1 }).adimlar[0];
    const beklenen = 0.2 / Math.sqrt(1 - RMSPROP.rho);
    expect(Math.abs(a?.adim.x ?? 0)).toBeCloseTo(beklenen, 6);
    expect(Math.abs(a?.adim.y ?? 0)).toBeCloseTo(beklenen, 6);
  });

  it("Adam'ın ilk adımı başlangıç düzeltmesiyle tam η, yönü gradyanın tersi", () => {
    const a = inis('adam', { oran: 0.25, adimSayisi: 1 }).adimlar[0];
    expect(a?.adim.x).toBeCloseTo(-0.25 * Math.sign(g0.x), 6);
    expect(a?.adim.y).toBeCloseTo(-0.25 * Math.sign(g0.y), 6);
    expect(a?.hafiza['m']?.x).toBeCloseTo((1 - ADAM.beta1) * g0.x, 12);
    expect(a?.hafiza['mh']?.x).toBeCloseTo(g0.x, 12);
  });

  it('plan her adımın oranını verir, gürültü gradyana eklenir', () => {
    const iz = inis('gd', { oran: (t) => 0.1 * (t + 1), adimSayisi: 3, gurultu: () => ({ x: 1, y: -1 }) });
    expect(iz.adimlar.map((a) => a.oran)).toEqual([0.1, 0.2, 0.30000000000000004]);
    expect(iz.adimlar[0]?.gradyan).toEqual({ x: g0.x + 1, y: g0.y - 1 });
  });

  it('büyük oranda gradyan inişi ıraksar, küçükte ıraksamaz', () => {
    expect(iraksadiMi(inis('gd', { oran: 0.6, adimSayisi: 30 }))).toBe(true);
    expect(iraksadiMi(inis('gd', { oran: 0.45, adimSayisi: 30 }))).toBe(false);
  });

  it('ıraksayan izin çizgileri haritanın içinde kalır', () => {
    const iz = inis('gd', { oran: 0.6, adimSayisi: 30 });
    for (const e of Object.values(izCizgileri(iz, 'gd', 0, 30, { renk: 'rota' }))) {
      for (const k of ['x1', 'y1', 'x2', 'y2']) expect(Math.abs(e?.[k] as number)).toBeLessThanOrEqual(5);
    }
  });

  it('son adımların ortalama kaybı', () => {
    const iz = inis('gd', { oran: 0.3, adimSayisi: 5 });
    expect(sonOrtalama(iz, 2)).toBeCloseTo((kayipOf(iz, 4) + kayipOf(iz, 5)) / 2, 12);
    expect(konumOf(iz, 0)).toEqual(VADI_BASLANGIC);
  });
});

describe('vadi konularının varsayılanları anlattıkları durumu gösterir', () => {
  it('momentum: aynı oranla gradyan inişini geçer; β büyükken dibi geçip salınır', () => {
    const h = momentumHesapla(varsayilan(momentumKonusu));
    expect(momentumSonucu(kayipOf(h.gd, 30), kayipOf(h.mom, 30))).toBe('momentum');
    // Varsayılan oranda gradyan inişi zikzak çizer: w₂ dibin iki yanına sırayla düşer.
    const y = h.gd.adimlar.slice(0, 4).map((a) => Math.sign(a.konum.y - VADI.dip.y));
    expect(y).toEqual([-1, 1, -1, 1]);
    const salinan = momentumHesapla({ ...varsayilan(momentumKonusu), beta: 0.95 });
    expect(salinan.mom.adimlar.some((a) => a.konum.x > VADI.dip.x)).toBe(true);
  });

  it('Adam konusu: RMSProp ve Adam gradyan inişinden ve momentumdan düşük kayba iner', () => {
    const { izler } = adamHesapla(varsayilan(adamKonusu));
    const L = (ad: keyof typeof izler) => kayipOf(izler[ad], 40);
    for (const uyarlanan of ['rmsprop', 'adam'] as const) {
      expect(L(uyarlanan)).toBeLessThan(L('gd'));
      expect(L(uyarlanan)).toBeLessThan(L('momentum'));
    }
  });

  it('öğrenme oranı planı: varsayılan tohumda iki plan da sabit oranı açık farkla geçer', () => {
    for (const plan of [2, 3]) {
      const h = planHesapla({ ...varsayilan(planKonusu), plan });
      const [s, p] = [sonOrtalama(h.sabit, 10), sonOrtalama(h.planli, 10)];
      expect(planSonucu(s, p)).toBe('plan');
      expect(s / p).toBeGreaterThan(5);
    }
  });

  it('iki iniş aynı gürültüyü kullanır: ilk adımda oranlar eşit olduğu için konumlar da eşit', () => {
    const h = planHesapla(varsayilan(planKonusu));
    expect(h.planli.adimlar[0]?.konum).toEqual(h.sabit.adimlar[0]?.konum);
    expect(h.planli.adimlar[1]?.konum).not.toEqual(h.sabit.adimlar[1]?.konum);
  });

  it('plan oranları: basamaklı her 20 adımda yarıya, kosinüs ortada yarıya iner', () => {
    expect([0, 19, 20, 40, 59].map((t) => planOrani('basamakli', 0.4, t))).toEqual([0.4, 0.4, 0.2, 0.1, 0.1]);
    expect(planOrani('kosinus', 0.4, 0)).toBe(0.4);
    expect(planOrani('kosinus', 0.4, 30)).toBeCloseTo(0.2, 12);
    expect(planOrani('kosinus', 0.4, 59)).toBeLessThan(0.001);
    expect(planOrani('sabit', 0.4, 50)).toBe(0.4);
  });
});

// PyTorch 2.13'ün çıktısı, float64 ile: vadide lr = 0,25 ile 5 adımın konumları, lr = 0,4 ile 60 adımlık iki planın
// bazı oranları. Kaynak betik: torch.optim.SGD, SGD(momentum=0.9), RMSprop(alpha=0.9, eps=1e-8),
// Adam(betas=(0.9, 0.999), eps=1e-8), lr_scheduler.StepLR(step_size=20, gamma=0.5) ve CosineAnnealingLR(T_max=60).
const TORCH = {
  gd: [[-3.625, -1.0], [-3.26875, -1.0], [-2.9303125, -1.0], [-2.608796875, -1.0], [-2.30335703125, -1.0]],
  momentum: [[-3.625, -1.0], [-2.93125, -4.15], [-1.9853124999999998, -3.835], [-0.8597031249999998, -0.7164999999999995], [0.3713304687500001, 1.8066500000000003]],
  rmsprop: [
    [-3.2094306016245713, 1.7094305867436193],
    [-2.6670519706885787, 1.2096140966907114],
    [-2.2294145018790075, 0.8321029510549565],
    [-1.8526424478395693, 0.5276121273835386],
    [-1.5167595743511033, 0.2741235947083778],
  ],
  adam: [
    [-3.750000001666667, 2.2500000001785714],
    [-3.500256771055194, 2.0006536739052514],
    [-3.250953812429946, 1.7524750620052338],
    [-3.0022838327422083, 1.506043947281355],
    [-2.7544486469833647, 1.262011206253096],
  ],
} as const;
// Planın t. adımda kullandığı oran, t sıfırdan.
const TORCH_PLAN = {
  basamakli: { 0: 0.4, 19: 0.4, 20: 0.2, 21: 0.2, 39: 0.2, 40: 0.1, 59: 0.1 },
  kosinus: { 0: 0.4, 19: 0.3089278070030055, 20: 0.30000000000000004, 21: 0.2907980999479094, 39: 0.1092019000520907, 40: 0.10000000000000009, 59: 0.00027409304908523354 },
} as const;

describe('PyTorch ile aynı sonuç', () => {
  it.each(['gd', 'momentum', 'rmsprop', 'adam'] as const)('%s: ilk 5 adımın konumları', (ad) => {
    const iz = inis(ad, { oran: 0.25, adimSayisi: 5, ...(ad === 'momentum' ? { beta: 0.9 } : {}) });
    TORCH[ad].forEach(([x, y], i) => {
      expect(iz.adimlar[i]?.konum.x).toBeCloseTo(x, 12);
      expect(iz.adimlar[i]?.konum.y).toBeCloseTo(y, 12);
    });
  });

  it.each(['basamakli', 'kosinus'] as const)('%s plan: StepLR ve CosineAnnealingLR oranları', (plan) => {
    for (const [t, oran] of Object.entries(TORCH_PLAN[plan])) expect(planOrani(plan, 0.4, Number(t))).toBeCloseTo(oran, 12);
  });
});

// Girdi ızgarası: kaydırıcının her konumu.
const izgara = (min: number, max: number, adim: number) =>
  Array.from({ length: Math.round((max - min) / adim) + 1 }, (_, i) => Math.round((min + i * adim) * 100) / 100);

describe('metinlerin söyledikleri her ayarda doğru', () => {
  const oranlar = izgara(0.05, 0.5, 0.05);
  const betalar = izgara(0.1, 0.95, 0.05);
  // Kaybın iki yöne düşen payları.
  const paylar = (k: { x: number; y: number }) => [VADI.a * (k.x - VADI.dip.x) ** 2, VADI.b * (k.y - VADI.dip.y) ** 2] as const;
  const kesisir = (iz: ReturnType<typeof inis>, son: number) =>
    iz.adimlar.slice(0, son).some((a, i) => (konumOf(iz, i).y - VADI.dip.y) * (a.konum.y - VADI.dip.y) < 0);

  it('momentum: gradyan inişinin gidişi orana göre seçilir', () => {
    for (const oran of oranlar) {
      const gd = inis('gd', { oran, adimSayisi: 30 });
      const gidis = gdGidisi(oran);
      // Dik inişte iz w₂'de dibi hiç geçmez; zikzakta geçer ve sapma küçülür; sınırda sapma aynı kalır.
      expect(kesisir(gd, 8), `${oran}`).toBe(gidis !== 'inis');
      const sapma = (t: number) => Math.abs(konumOf(gd, t).y - VADI.dip.y);
      if (gidis === 'zikzak') expect(sapma(8)).toBeLessThan(sapma(1));
      if (gidis === 'sinir') expect(sapma(30)).toBeCloseTo(sapma(0), 9);
    }
    expect(oranlar.filter((o) => gdGidisi(o) === 'sinir')).toEqual([0.5]);
  });

  it('momentum: her sonuç dalının anlattığı gerçekten olur', () => {
    for (const oran of oranlar) {
      for (const beta of betalar) {
        const { gd, mom } = momentumHesapla({ oran, beta });
        const [Lg, Lm] = [kayipOf(gd, 30), kayipOf(mom, 30)];
        const [g1, g2] = paylar(konumOf(gd, 30));
        const m1 = paylar(konumOf(mom, 30))[0];
        const ad = `η ${oran}, β ${beta}`;
        const sonuc = momentumSonucu(Lg, Lm, gdGidisi(oran));
        // Momentum önde: gradyan inişinin kalan kaybı yatık yönde ve momentum o yönde dibe daha yakın.
        if (sonuc === 'momentum') {
          expect(g1, ad).toBeGreaterThan(g2);
          expect(m1, ad).toBeLessThan(g1);
        }
        // Sınırda: gradyan inişinin kaybının neredeyse hepsi sönmeyen w₂ salınımında, momentumda salınım sönmüş.
        if (sonuc === 'sinir') {
          expect(g2 / Lg, ad).toBeGreaterThan(0.99);
          // Salınımın genliği küçülür: son 10 adımın en büyük sapması ilk 10 adımınkinden küçük.
          const genlik = (ilk: number, son: number) => Math.max(...mom.adimlar.slice(ilk, son).map((a) => Math.abs(a.konum.y - VADI.dip.y)));
          expect(genlik(20, 30), ad).toBeLessThan(genlik(0, 10));
        }
        // Gradyan inişi önde: momentum dibi geçmiştir.
        if (sonuc === 'gd') expect(mom.adimlar.some((a) => a.konum.x > VADI.dip.x), ad).toBe(true);
        expect(iraksadiMi(gd) || iraksadiMi(mom), ad).toBe(false);
      }
    }
  });

  it('momentum: w₁ yönünde ilk adımlarda hız gradyandan büyük, adım gradyan inişininkinden uzun', () => {
    for (const oran of oranlar) {
      for (const beta of betalar) {
        const { gd, mom } = momentumHesapla({ oran, beta });
        for (let t = 2; t <= 8; t++) {
          if (konumOf(mom, t).x > VADI.dip.x) break;
          expect(Math.abs(mom.adimlar[t - 1]?.adim.x ?? 0), `η ${oran}, β ${beta}, t ${t}`).toBeGreaterThan(Math.abs(gd.adimlar[t - 1]?.adim.x ?? 0));
        }
      }
    }
  });

  it('Adam: gradyanın işareti değişmedikçe w₁ adımı η’yı geçmez ve kısalır; hız birikmez', () => {
    for (const oran of oranlar) {
      const iz = inis('adam', { oran, adimSayisi: 40 });
      let onceki = Infinity;
      for (const a of iz.adimlar) {
        if (a.konum.x > VADI.dip.x) break;
        const boy = Math.abs(a.adim.x);
        expect(boy, `η ${oran}`).toBeLessThanOrEqual(oran * (1 + 1e-9));
        expect(boy, `η ${oran}`).toBeLessThanOrEqual(onceki);
        onceki = boy;
      }
    }
  });

  it('Adam konusu dene metni: 0,1’de momentum önde, RMSProp ve Adam dibe varamaz; 0,4’te RMSProp önde, gradyan inişi momentumu ve Adam’ı geçer', () => {
    const L = (oran: number) => {
      const { izler } = adamHesapla({ ...varsayilan(adamKonusu), oran });
      return (ad: keyof typeof izler) => kayipOf(izler[ad], 40);
    };
    const kucuk = L(0.1);
    for (const ad of ['gd', 'rmsprop', 'adam'] as const) expect(kucuk('momentum')).toBeLessThan(kucuk(ad));
    expect(kucuk('rmsprop')).toBeGreaterThan(1);
    expect(kucuk('adam')).toBeGreaterThan(1);
    const buyuk = L(0.4);
    for (const ad of ['gd', 'momentum', 'adam'] as const) expect(buyuk('rmsprop')).toBeLessThan(buyuk(ad));
    expect(buyuk('gd')).toBeLessThan(buyuk('momentum'));
    expect(buyuk('gd')).toBeLessThan(buyuk('adam'));
  });

  it('plan: metindeki adım numaraları o adımda kullanılan oranı gösterir', () => {
    for (const plan of [2, 3]) {
      for (const oran of oranlar) {
        const { timeline } = planKonusu.uret({ ...varsayilan(planKonusu), plan, oran });
        const durumlar = resolveStates(timeline);
        const { planli } = planHesapla({ ...varsayilan(planKonusu), plan, oran });
        // t. adımda kullanılan oran, t birden.
        const kullanilan = (t: number) => planli.adimlar[t - 1]?.oran;
        timeline.steps.forEach((adim, i) => {
          const d = (durumlar[i]?.['deger'] ?? {}) as Record<string, number>;
          // Plan adımı: ilk 20 adım, 21. ve 41. adımdan sonraki dilimler, 60. adım.
          if (adim.id.startsWith('plan-')) {
            expect(d['r0']).toBe(kullanilan(1));
            expect(d['r20']).toBe(kullanilan(21));
            expect(d['r40']).toBe(kullanilan(41));
            expect(d['r59']).toBe(kullanilan(60));
          }
          if (adim.id.startsWith('planli@')) expect(d['oranT'], adim.id).toBe(kullanilan(d['t'] ?? 0));
        });
      }
    }
  });
});

// Bir yoldaki bütün noktalar.
const noktalarOf = (d: string) => [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));

describe('yüzey sahnesinin çukur kipi', () => {
  it('vadinin bantları her eşikte kaybın eşiğe eşit olduğu yerden geçer', () => {
    const yollar = bantlar('vadi');
    expect(yollar).toHaveLength(CUKUR_ESIKLERI.length);
    const kenar = HARITA.boy / 60;
    yollar.forEach((d, k) => {
      const ic = noktalarOf(d).filter((p) => p.x > HARITA.x + kenar && p.x < HARITA.x + HARITA.boy - kenar && p.y > HARITA.y + kenar && p.y < HARITA.y + HARITA.boy - kenar);
      expect(ic.length).toBeGreaterThan(0);
      const esik = CUKUR_ESIKLERI[k] ?? 0;
      for (const p of ic) expect(Math.abs(vadiKaybi(geriHx(p.x), geriHy(p.y)) - esik) / esik).toBeLessThan(0.05);
    });
  });

  it('en içteki bant dibi çevreler, dibe en yakın bant en dar olandır', () => {
    const ic = noktalarOf(bantlar('vadi').at(-1) ?? '');
    expect(Math.min(...ic.map((p) => p.x))).toBeLessThan(hx(VADI.dip.x));
    expect(Math.max(...ic.map((p) => p.x))).toBeGreaterThan(hx(VADI.dip.x));
    expect(Math.min(...ic.map((p) => p.y))).toBeLessThan(hy(VADI.dip.y));
    expect(Math.max(...ic.map((p) => p.y))).toBeGreaterThan(hy(VADI.dip.y));
  });

  it('çukur kipinde işaret dip varlığıyla çizilir; tepe varlığı yok sayılır', () => {
    const veri = yuzeyVerisi(['vadi']);
    expect(veri.vadi?.kip).toBe('cukur');
    expect(yuzeyYerlesimi(veri, { tepe: {} }, {}, {}, 'tr').isaret).toBeNull();
    const y = yuzeyYerlesimi(veri, { dip: { opacity: 0.5 } }, {}, {}, 'tr');
    expect(y.isaret).toEqual({ x: hx(VADI.dip.x), y: hy(VADI.dip.y), opak: 0.5 });
    expect(y.kip).toBe('cukur');
  });

  it('logaritmik grafikte her on kat eşit aralıkta; sınırın dışındaki değer kutuda kalır', () => {
    const frame = {
      grafik: { n: 4, alt: 0.01, ust: 100, log: 1 },
      'nokta-a-0': { i: 0, deger: 100, seri: 'a' },
      'nokta-a-1': { i: 1, deger: 1, seri: 'a' },
      'nokta-a-2': { i: 2, deger: 0.01, seri: 'a' },
      'nokta-a-3': { i: 3, deger: 1e-9, seri: 'a' },
      'nokta-a-4': { i: 4, deger: 1e9, seri: 'a' },
    };
    const y = yuzeyYerlesimi(yuzeyVerisi(['vadi']), frame, {}, {}, 'tr');
    const [ust, orta, alt, altDisi, ustDisi] = y.noktalar.map((p) => p.y);
    expect(orta).toBeCloseTo(((ust ?? 0) + (alt ?? 0)) / 2, 9);
    expect(altDisi).toBe(alt);
    expect(ustDisi).toBe(ust);
    const g = BOLGE.grafik;
    for (const p of y.noktalar) expect(p.y).toBeGreaterThan(g.y);
  });

  it('noktalar serilere ayrılır, her seri kendi rengini ve saydamlığını taşır', () => {
    const y = yuzeyYerlesimi(
      yuzeyVerisi(['vadi']),
      {
        grafik: { n: 2 },
        'nokta-gd-0': { i: 0, deger: 0.5, seri: 'gd', renk: 'murekkep', opacity: 0.3 },
        'nokta-gd-1': { i: 1, deger: 0.4, seri: 'gd', renk: 'murekkep', opacity: 0.3 },
        'nokta-adam-0': { i: 0, deger: 0.5, seri: 'adam', renk: 'rota' },
      },
      {},
      {},
      'tr',
    );
    expect(y.seriler.map((s) => [s.ad, s.noktalar.length, s.opak])).toEqual([
      ['gd', 2, 0.3],
      ['adam', 1, 1],
    ]);
    expect(y.seriler[0]?.renk).not.toBe(y.seriler[1]?.renk);
  });

  it('renkli yazının metni işaretin sağından başlar', () => {
    const y = yuzeyYerlesimi(yuzeyVerisi(['vadi']), { 'yazi-a': { x: 344, y: 226, etiket: 'a', renk: 'rota' } }, { a: 'Adam' }, {}, 'tr');
    expect(y.yazilar[0]?.x).toBe(344 + YAZI_ISARETI);
    expect(y.yazilar[0]?.isaret?.x).toBeGreaterThanOrEqual(344);
  });

  it('konuların her karesinde iz ve noktalar haritada ve grafikte, saydamlık değişimi yalnızca çizilmiş parçalara', () => {
    for (const konu of [momentumKonusu, adamKonusu, planKonusu]) {
      const { timeline } = konu.uret(varsayilan(konu));
      for (const d of resolveStates(timeline)) {
        for (const [id, e] of Object.entries(d)) {
          if (id.startsWith('iz-')) for (const k of ['x1', 'y1', 'x2', 'y2']) expect(typeof e[k], `${konu.slug} ${id}`).toBe('number');
          if (id.startsWith('nokta-')) expect(typeof e['deger'], `${konu.slug} ${id}`).toBe('number');
        }
      }
    }
  });
});
