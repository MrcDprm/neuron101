import type { Step } from '@root101/cekirdek';
import { haritada, inis, izCizgileri, iraksadiMi, kayipNoktalari, kayipOf, konumOf, logTabani, sonOrtalama, type Iz, type Nokta } from '@/lib/inis-yontemleri.ts';
import { konuTanimla, type Uretim, yamaBirlestir } from '@/lib/konu.ts';
import { tohumluUretec } from '@/lib/rastgele.ts';
import { VADI, vadiGradyani } from '@/lib/vadi.ts';

// Gürültülü gradyanla iniş: gerçek eğitimde gradyan bir mini-batch'ten hesaplanır ve her adımda biraz şaşar. Burada
// bu, gradyana tohumlu normal gürültü eklenerek taklit edilir. Aynı gürültüyle iki iniş yapılır: biri sabit
// oranla, öbürü seçilen planla. Sabit oranla iz dibin çevresinde titrer; plan oranı küçültünce iz dibe oturur.
export const ADIM = 60;
// Gürültünün standart sapması, gradyanın her bileşeninde.
export const GURULTU = 1;
// Basamaklı planda oran her 20 adımda yarıya iner, PyTorch'taki StepLR(step_size=20, gamma=0.5) gibi.
export const BASAMAK = { boy: 20, carpan: 0.5 } as const;
// Sonuçta son 10 adımın ortalama kaybı karşılaştırılır; tek bir adımın kaybı gürültüye bağlıdır.
export const SON = 10;
// Planlı inişte durulan adımlar.
const DURAKLAR = [20, 40, 60] as const;

export type PlanAdi = 'sabit' | 'basamakli' | 'kosinus';
const PLANLAR: readonly PlanAdi[] = ['sabit', 'basamakli', 'kosinus'];

// t. adımın oranı, t 0'dan başlar. Kosinüs planı PyTorch'taki CosineAnnealingLR(T_max=60) gibi: oran yarım bir
// kosinüs eğrisiyle başlangıç değerinden sıfıra iner.
export function planOrani(plan: PlanAdi, oran0: number, t: number): number {
  if (plan === 'basamakli') return oran0 * BASAMAK.carpan ** Math.floor(t / BASAMAK.boy);
  if (plan === 'kosinus') return 0.5 * oran0 * (1 + Math.cos((Math.PI * t) / ADIM));
  return oran0;
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const plan: PlanAdi = PLANLAR[Math.round(g['plan'] ?? 3) - 1] ?? 'kosinus';
  const oran0 = g['oran'] ?? 0.4;
  const tohum = Math.round(g['tohum'] ?? 8);
  // Gürültü bir kez çekilir ve iki inişte de aynı sırayla kullanılır: fark yalnızca orandan gelir.
  const r = tohumluUretec(tohum);
  const gurultu: Nokta[] = Array.from({ length: ADIM }, () => {
    const x = r.normal(0, GURULTU);
    return { x, y: r.normal(0, GURULTU) };
  });
  const gurultuOf = (t: number) => gurultu[t] ?? { x: 0, y: 0 };
  const sabit = inis('gd', { oran: oran0, adimSayisi: ADIM, gurultu: gurultuOf });
  const planli = inis('gd', { oran: (t) => planOrani(plan, oran0, t), adimSayisi: ADIM, gurultu: gurultuOf });
  return { plan, oran0, tohum, sabit, planli };
}

// Sonuç: son 10 adımın ortalama kaybı ötekinin onda dokuzundan küçük olan önde; değilse ikisi aynı yerde.
export function sonuc(sabit: number, planli: number): 'plan' | 'sabit' | 'ayni' {
  if (planli < 0.9 * sabit) return 'plan';
  if (sabit < 0.9 * planli) return 'sabit';
  return 'ayni';
}

const SABIT = { renk: 'murekkep' } as const;
const PLAN = { renk: 'rota' } as const;
// Yayılım, Nokta arayüzünü sahne varlığına uyan düz bir nesneye çevirir.
const ajan = (iz: Iz, t: number) => ({ ...haritada(konumOf(iz, t)) });

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const { plan, oran0, sabit, planli } = hesapla(girdi);
  // İlk adımın gradyanı: gürültüsüz hali ve eklenen gürültü.
  const temiz = vadiGradyani(sabit.baslangic.x, sabit.baslangic.y);
  const ilk = sabit.adimlar[0]?.gradyan ?? temiz;
  const oS = sonOrtalama(sabit, SON);
  const oP = sonOrtalama(planli, SON);
  const uzaklik = (iz: Iz) => Math.hypot(konumOf(iz, ADIM).x - VADI.dip.x, konumOf(iz, ADIM).y - VADI.dip.y);

  const steps: Step[] = [
    { id: 'vadi', duration: 700 },
    {
      id: 'gurultu',
      duration: 1100,
      patch: yamaBirlestir(izCizgileri(sabit, 'sabit', 0, 1, SABIT), kayipNoktalari(sabit, 'sabit', 1, 1, SABIT), {
        'ajan-sabit': ajan(sabit, 1),
        'yazi-sabit': { x: 344, y: 226, etiket: 'sabit', renk: SABIT.renk },
        deger: { t: 1 },
      }),
    },
    {
      id: 'sabit',
      duration: 1400,
      patch: yamaBirlestir(izCizgileri(sabit, 'sabit', 1, ADIM, SABIT), kayipNoktalari(sabit, 'sabit', 2, ADIM, SABIT), {
        'ajan-sabit': ajan(sabit, ADIM),
        deger: { t: ADIM, Ls: kayipOf(sabit, ADIM) },
      }),
    },
    {
      id: 'titreme',
      duration: 1100,
      patch: { 'ajan-sabit': { vurgu: 1 }, deger: { oS, uS: uzaklik(sabit), sonAdim: oran0 * GURULTU } },
    },
  ];

  if (plan === 'sabit') {
    steps.push({ id: 'plan-sabit', duration: 900, patch: { 'ajan-sabit': { vurgu: 0 } } });
  } else {
    const oranlar = { r0: planOrani(plan, oran0, 0), r20: planOrani(plan, oran0, 20), r40: planOrani(plan, oran0, 40), r59: planOrani(plan, oran0, ADIM - 1) };
    steps.push({
      id: `plan-${plan}`,
      duration: 1000,
      patch: yamaBirlestir(kayipNoktalari(planli, 'plan', 0, 0, PLAN), {
        'ajan-sabit': { vurgu: 0 },
        'ajan-plan': { ...ajan(planli, 0), renk: 'pirinc', vurgu: 1 },
        'yazi-plan': { x: 344, y: 248, etiket: plan, renk: PLAN.renk },
        deger: { t: 0, ...oranlar },
      }),
    });
    let onceki = 0;
    DURAKLAR.forEach((n, i) => {
      steps.push({
        id: `planli@${i + 1}`,
        duration: 1200,
        patch: yamaBirlestir(izCizgileri(planli, 'plan', onceki, n, PLAN), kayipNoktalari(planli, 'plan', onceki + 1, n, PLAN), {
          'ajan-plan': { ...ajan(planli, n), vurgu: 0 },
          'yazi-oran': { x: 344, y: 276, etiket: 'oran' },
          deger: { t: n, oranT: planOrani(plan, oran0, n - 1), Lp: kayipOf(planli, n), Lsn: kayipOf(sabit, n) },
        }),
      });
      onceki = n;
    });
    steps.push({
      id: `sonuc-${sonuc(oS, oP)}`,
      duration: 900,
      patch: { 'yazi-oran': null, deger: { oS, oP, uS: uzaklik(sabit), uP: uzaklik(planli), kat: oP > 0 ? oS / oP : 0 } },
    });
  }
  steps.push({ id: 'ozet', duration: 500 });

  const uyari = iraksadiMi(sabit) || iraksadiMi(planli) ? 'savrulma' : 1 - 2 * VADI.b * oran0 <= -1 ? 'sinir' : undefined;
  return {
    timeline: {
      initial: {
        yuzey: { ad: 'vadi' },
        dip: { opacity: 1 },
        'ajan-sabit': { ...ajan(sabit, 0), renk: 'pirinc' },
        grafik: { n: ADIM, alt: logTabani(plan === 'sabit' ? [sabit] : [sabit, planli]), ust: 100, log: 1 },
        ...kayipNoktalari(sabit, 'sabit', 0, 0, SABIT),
        deger: {
          t: 0,
          L0: sabit.kayip0,
          gx: temiz.x,
          gy: temiz.y,
          nx: ilk.x - temiz.x,
          ny: ilk.y - temiz.y,
        },
        hesap: { oran0, sigma: GURULTU, oS, oP },
      },
      steps,
    },
    ...(uyari ? { uyari } : {}),
  };
}

export default konuTanimla({
  unite: 'derin-egitim',
  slug: 'ogrenme-orani-plani',
  sira: 5,
  sahne: { tur: 'yuzey', yuzeyler: ['vadi'] },
  onKosul: ['ornekten-ogrenmek/ogrenme-orani', 'derin-egitim/momentum'],
  ilgili: ['derin-egitim/adam', 'derin-egitim/erken-durdurma'],
  girdiler: [
    { id: 'plan', min: 1, max: 3, adim: 1, varsayilan: 3 },
    { id: 'oran', min: 0.05, max: 0.5, adim: 0.05, varsayilan: 0.4 },
    { id: 'tohum', min: 1, max: 99, adim: 1, varsayilan: 8 },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      const iz = (z: Iz) => z.adimlar.flatMap((a) => [a.oran, a.konum.x, a.konum.y, a.kayip]);
      return [...iz(h.sabit), ...iz(h.planli)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'import math, random',
        '',
        'lr0, T, plan = {oran}, 60, {plan:t}',
        'random.seed({tohum:t})',
        'N = [(random.gauss(0, 1),',
        '      random.gauss(0, 1))',
        '     for _ in range(T)]',
        '',
        'def gradyan(w, n):',
        '    return [0.2 * (w[0] - 3.5) + n[0],',
        '            4.0 * (w[1] + 1) + n[1]]',
        '',
        'def oran(p, t):',
        '    if p == 2:',
        '        return lr0 * 0.5 ** (t // 20)',
        '    if p == 3:',
        '        c = math.cos(math.pi * t / T)',
        '        return 0.5 * lr0 * (1 + c)',
        '    return lr0',
        '',
        'def egit(p):',
        '    w = [-4.0, 2.5]',
        '    for t in range(T):',
        '        g = gradyan(w, N[t])',
        '        w = [x - oran(p, t) * gi',
        '             for x, gi in zip(w, g)]',
        '    return w',
        '',
        'print("sabit:", egit(1))',
        'print("plan:", egit(plan))',
      ],
      isaret: {
        vadi: [9, 10, 11],
        gurultu: [4, 5, 6, 7, 10, 11],
        sabit: [21, 22, 23, 24, 25, 26, 29],
        titreme: [25, 26],
        'plan-sabit': [19],
        'plan-basamakli': [14, 15],
        'plan-kosinus': [16, 17, 18],
        planli: [23, 24, 25, 26],
        'sonuc-plan': [29, 30],
        'sonuc-sabit': [29, 30],
        'sonuc-ayni': [29, 30],
        ozet: [13, 14, 15, 16, 17, 18, 19],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torch.optim import lr_scheduler',
        '',
        'def kayip(w):',
        '    return (0.1 * (w[0] - 3.5) ** 2',
        '            + 2.0 * (w[1] + 1) ** 2)',
        '',
        'w = torch.tensor([-4.0, 2.5])',
        'w.requires_grad_()',
        'opt = torch.optim.SGD([w], lr={oran})',
        'plan = lr_scheduler.CosineAnnealingLR(',
        '    opt, T_max=60)',
        '# basamaklı: lr_scheduler.StepLR(',
        '#     opt, step_size=20, gamma=0.5)',
        'torch.manual_seed({tohum:t})',
        'for t in range(60):',
        '    opt.zero_grad()',
        '    kayip(w).backward()',
        '    w.grad += torch.randn(2)',
        '    opt.step()',
        '    plan.step()',
        'print(w.tolist(), kayip(w).item())',
      ],
      isaret: {
        vadi: [4, 5, 6],
        gurultu: [15, 19],
        sabit: [10, 16, 17, 18, 19, 20],
        titreme: [20],
        'plan-sabit': [10],
        'plan-basamakli': [13, 14],
        'plan-kosinus': [11, 12],
        planli: [16, 20, 21],
        'sonuc-plan': [22],
        'sonuc-sabit': [22],
        'sonuc-ayni': [22],
        ozet: [11, 12, 21],
      },
    },
  },
});
