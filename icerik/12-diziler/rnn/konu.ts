import type { StatePatch, Step, Value } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { sabitSayi } from '@/lib/bicim.ts';
import { DILLER, kimlikler, ORNEKLER, SOZLUK, BITIS, type Dil } from '@/lib/dizi.ts';
import { al, norm, rnnDil, gommeSatiri, type Agirlik } from '@/lib/yinelemeli.ts';
import { vektorYazisi } from '@/components/sahneler/AgSahnesi.tsx';
import RNN from '@/lib/dizi-rnn.json';

// RNN dil modeli cümle boyunca açılır: her adımda kelimenin vektörü ve önceki gizli durum, aynı ağırlıklarla yeni
// gizli durumu verir; gizli durumdan sonraki kelimenin olasılıkları çıkar. Girdi nokta artı cümledir, model böyle
// eğitildi. Sahneye üç adım sığar: seçilen adım ve ondan önceki iki adım.
// Varsayılan: 1. cümle, 5. adım. Türkçede girdi izler, İngilizcede watches; iki dilde de en olası aday doğru kelime
// ve aynı kelime cümlenin başında, öncekiler olmadan verilince doğru kelimenin olasılığı neredeyse sıfıra düşer.
// Adım yamaları burada parça parça kurulur; StatePatch salt okunur olduğu için yazılabilir eşi.
type Yama = Record<string, Record<string, Value> | null>;

const VARSAYILAN = { cumle: 1, adim: 5 } as const;
const PENCERE = 3;
const GIZLI = 16;
// Adım 1'den başlar; en az 3 ki pencere hep üç adımı göstersin. En uzun cümle 17 kelimedir.
const ADIM = { min: PENCERE, max: Math.max(...ORNEKLER.map((o) => Math.max(o.tr.length, o.en.length))) } as const;

const A: Readonly<Record<Dil, Agirlik>> = { tr: RNN.tr.agirlik, en: RNN.en.agirlik };
const parametre = (dil: Dil) => Object.values(A[dil]).reduce((t, v) => t + v.length, 0);

// Sahnede sütunların ortası ve satırların yerleri, piksel. Şeritler 16 hücre, hücre 10 piksel.
const SUTUN = [110, 285, 460] as const;
const HUCRE = 10;
const SERIT = GIZLI * HUCRE;
const BLOK = { w: 90, h: 30, y: 66 } as const;
const SATIR = { kelime: 24, x: 36, h: 116, aday: 150, aralik: 20, formul: 228, ayni: 250, bellek: 288, bellekSatir: 312 } as const;
// Gömme değerleri tanh'tan geçmez, gizli durumunkinden büyüktür; şerit 2'de tam doygun.
const OLCEK = { x: 2, h: 1 } as const;

const yuzdesiz = (p: number, dil: Dil) => sabitSayi(p, 2, dil);

export function hesapla(g: Readonly<Record<string, number>>) {
  const cumle = Math.min(ORNEKLER.length - 1, Math.max(0, Math.round(g['cumle'] ?? VARSAYILAN.cumle)));
  const adim = Math.min(ADIM.max, Math.max(ADIM.min, Math.round(g['adim'] ?? VARSAYILAN.adim)));
  const dil = (d: Dil) => {
    const kelimeler = [BITIS, ...ORNEKLER[cumle]![d]];
    const ids = kimlikler(d, kelimeler);
    // Son kelime noktadır; ondan sonrası bilinmez. Girdi en çok sondan bir önceki kelimeye kadar gider.
    const n = ids.length - 1;
    const s = Math.min(adim, n) - 1;
    const adimlar = rnnDil(A[d], ids.slice(0, s + 1));
    const ilk = s - PENCERE + 1;
    const sutunlar = Array.from({ length: PENCERE }, (_, j) => {
      const t = ilk + j;
      const a = adimlar[t]!;
      const sira = a.p.map((p, i) => ({ i, p })).sort((x, y) => y.p - x.p || x.i - y.i);
      return { t, girdi: ids[t]!, hedef: ids[t + 1]!, x: gommeSatiri(al(A[d], 'gomme.weight'), ids[t]!, 16), h: a.h, adaylar: sira.slice(0, 3), ph: a.p[ids[t + 1]!]! };
    });
    // Aynı kelime cümlenin başında: girdi nokta ve kelime.
    const yalniz = rnnDil(A[d], [ids[0]!, ids[s]!])[1]!;
    const yalnizSira = yalniz.p.map((p, i) => ({ i, p })).sort((x, y) => y.p - x.p || x.i - y.i);
    return { n, s, sutunlar, yalniz: yalniz.p[ids[s + 1]!]!, yalnizAday: yalnizSira.slice(0, 3), hNorm: norm(adimlar[s]!.h) };
  };
  return { cumle, adim, tr: dil('tr'), en: dil('en') };
}

type Hesap = ReturnType<typeof hesapla>;
type Sutun = Hesap['tr']['sutunlar'][number];

const kelimeOf = (dil: Dil, i: number) => SOZLUK[dil][i]!;
const adayYazisi = (dil: Dil, c: { i: number; p: number }, hedef: number) => `${kelimeOf(dil, c.i)} ${yuzdesiz(c.p, dil)}${c.i === hedef ? ' ✓' : ''}`;

// Bir sütunun dile bağlı parçaları: kelime, gömme şeridi; gizli durum ve adaylar istenirse.
function sutunYamasi(h: Hesap, j: number, parca: { girdi?: boolean; gizli?: boolean; aday?: boolean }): StatePatch {
  const yama: Yama = {};
  const cx = SUTUN[j]!;
  for (const dil of DILLER) {
    const s: Sutun = h[dil].sutunlar[j]!;
    const ad = j === 0;
    if (parca.girdi) {
      yama[`yazi-kelime-${dil}-${j}`] = { dil, x: cx, y: SATIR.kelime, metin: kelimeOf(dil, s.girdi) };
      yama[`vektor-x-${dil}-${j}`] = { dil, x: cx - SERIT / 2, y: SATIR.x, v: vektorYazisi(s.x), hucre: HUCRE, olcek: OLCEK.x, ...(ad ? { metin: 'x' } : {}) };
    }
    if (parca.gizli) {
      yama[`vektor-h-${dil}-${j}`] = { dil, x: cx - SERIT / 2, y: SATIR.h, v: vektorYazisi(s.h), hucre: HUCRE, olcek: OLCEK.h, ...(ad ? { metin: 'h' } : {}) };
    }
    if (parca.aday) {
      s.adaylar.forEach((c, k) => {
        yama[`yazi-aday-${dil}-${j}-${k}`] = { dil, x: cx, y: SATIR.aday + k * SATIR.aralik, metin: adayYazisi(dil, c, s.hedef) };
      });
    }
  }
  return yama;
}

// Dilden bağımsız parçalar: hücre bloğu ve okları. Bloklar aynı yerde, her dilde aynı ağırlıkla çalışır.
function hucreYamasi(j: number): StatePatch {
  const cx = SUTUN[j]!;
  const yama: Yama = {
    [`blok-rnn-${j}`]: { x: cx - BLOK.w / 2, y: BLOK.y, w: BLOK.w, h: BLOK.h, etiket: 'rnn', renk: 'pirinc' },
    [`ok-asagi-x-${j}`]: { x1: cx, y1: SATIR.x + HUCRE + 2, x2: cx, y2: BLOK.y - 2 },
    [`ok-asagi-h-${j}`]: { x1: cx, y1: BLOK.y + BLOK.h + 2, x2: cx, y2: SATIR.h - 2 },
  };
  // Önceki gizli durum soldan gelir: ilk sütunda ya sıfır vektörü ya da pencerenin dışındaki adımlardan.
  const solda = j === 0 ? 4 : SUTUN[j - 1]! + BLOK.w / 2;
  yama[`ok-yan-${j}`] = { x1: solda, y1: BLOK.y + BLOK.h / 2, x2: cx - BLOK.w / 2 - 1, y2: BLOK.y + BLOK.h / 2 };
  return yama;
}

const yazi = (id: string, y: number, etiket: string): StatePatch => ({ [`yazi-${id}`]: { x: 280, y, etiket } });

function bellekYamasi(h: Hesap): StatePatch {
  const yama: Yama = { ...yazi('bellek', SATIR.bellek, 'bellek') };
  for (const dil of DILLER) {
    const d = h[dil];
    const hedef = d.sutunlar[PENCERE - 1]!.hedef;
    yama[`yazi-yalniz-${dil}`] = { dil, x: 280, y: SATIR.bellekSatir, metin: d.yalnizAday.map((c) => adayYazisi(dil, c, hedef)).join('   ') };
  }
  return yama;
}

const vurgu = (deger: number): StatePatch => Object.fromEntries(SUTUN.map((_, j) => [`blok-rnn-${j}`, { vurgu: deger }]));

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const son = (d: Dil) => h[d].sutunlar[PENCERE - 1]!;
  const deger = {
    cumle: h.cumle,
    adim: h.adim,
    gizli: GIZLI,
    pencere: PENCERE,
    sozlukTr: SOZLUK.tr.length,
    sozlukEn: SOZLUK.en.length,
    paramTr: parametre('tr'),
    paramEn: parametre('en'),
    kayipTr: RNN.tr.kayip,
    kayipEn: RNN.en.kayip,
    dogrulukTr: 100 * RNN.tr.dogruluk,
    dogrulukEn: 100 * RNN.en.dogruluk,
  };
  const hesap = {
    uzunlukTr: h.tr.n,
    uzunlukEn: h.en.n,
    adimTr: h.tr.s + 1,
    adimEn: h.en.s + 1,
    ilkTr: h.tr.s + 2 - PENCERE,
    ilkEn: h.en.s + 2 - PENCERE,
    ilkAdayTr: h.tr.sutunlar[0]!.adaylar[0]!.p,
    ilkAdayEn: h.en.sutunlar[0]!.adaylar[0]!.p,
    phTr: son('tr').ph,
    phEn: son('en').ph,
    p1Tr: son('tr').adaylar[0]!.p,
    p1En: son('en').adaylar[0]!.p,
    yalnizTr: h.tr.yalniz,
    yalnizEn: h.en.yalniz,
    normTr: h.tr.hNorm,
    normEn: h.en.hNorm,
  };
  const steps: Step[] = [
    { id: 'gomme', duration: 1000, patch: { ...sutunYamasi(h, 0, { girdi: true }) } },
    { id: 'gizli', duration: 1100, patch: { ...hucreYamasi(0), ...sutunYamasi(h, 0, { gizli: true }), ...yazi('formul', SATIR.formul, 'formul') } },
    { id: 'aday', duration: 1000, patch: sutunYamasi(h, 0, { aday: true }) },
    {
      id: 'acilim',
      duration: 1400,
      patch: { ...hucreYamasi(1), ...hucreYamasi(2), ...sutunYamasi(h, 1, { girdi: true, gizli: true, aday: true }), ...sutunYamasi(h, 2, { girdi: true, gizli: true, aday: true }) },
    },
    { id: 'agirlik', duration: 1100, patch: { ...vurgu(1), ...yazi('ayni', SATIR.ayni, 'ayni') } },
    {
      id: 'tahmin',
      duration: 1100,
      patch: { ...vurgu(0), [`blok-rnn-${PENCERE - 1}`]: { vurgu: 1 }, ...Object.fromEntries(DILLER.map((d) => [`vektor-h-${d}-${PENCERE - 1}`, { vurgu: 1 }])) },
    },
    { id: 'bellek', duration: 1200, patch: bellekYamasi(h) },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'rnn',
  sira: 4,
  sahne: { tur: 'ag' },
  onKosul: ['diziler/kelime-gommeleri', 'diziler/dizi-verisi', 'sinir-agi/ileri-yayilim'],
  ilgili: ['diziler/zamanda-geri-yayilim', 'diziler/lstm-gru', 'diziler/dil-modeli'],
  girdiler: [
    { id: 'cumle', min: 0, max: ORNEKLER.length - 1, adim: 1, varsayilan: VARSAYILAN.cumle },
    { id: 'adim', min: ADIM.min, max: ADIM.max, adim: 1, varsayilan: VARSAYILAN.adim },
  ],
  uret,
  defter: {
    // Defter Türkçe modelle çalışır: seçilen adımın numarası, doğru kelimenin olasılığı, en olası aday ve olasılığı,
    // aynı kelime cümle başında verilince doğru kelimenin olasılığı ve gizli durumun boyu.
    hesapla: (g) => {
      const d = hesapla(g).tr;
      const s = d.sutunlar[PENCERE - 1]!;
      return [d.s, s.hedef, s.ph, s.adaylar[0]!.i, s.adaylar[0]!.p, d.yalniz, d.hNorm];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'def r(k, n=1):',
        '    a = np.array(AGIRLIK[k])',
        '    return a.reshape(n, -1)',
        'V = len(SOZLUK)',
        "E = r('gomme.weight', V)",
        "Wx = r('rnn.weight_ih_l0', 16)",
        "Wh = r('rnn.weight_hh_l0', 16)",
        "bx = r('rnn.bias_ih_l0')[0]",
        "bh = r('rnn.bias_hh_l0')[0]",
        "Wo = r('cikis.weight', V)",
        "bo = r('cikis.bias')[0]",
        '',
        "c = ['.'] + CUMLELER[{cumle:t}]",
        'ids = [SOZLUK.index(w) for w in c]',
        'n = min({adim:t}, len(c) - 1)',
        'h = np.zeros(16)',
        'for t in range(n):',
        '    x = E[ids[t]]',
        '    h = np.tanh(Wx @ x + bx',
        '                + Wh @ h + bh)',
        'z = Wo @ h + bo',
        'p = np.exp(z - z.max())',
        'p /= p.sum()',
        'en = np.argsort(-p)[:3]',
        'print([SOZLUK[i] for i in en])',
        'print(p[en], p[ids[n]])',
      ],
      isaret: {
        gomme: [6, 7, 20],
        gizli: [8, 9, 10, 11, 18, 21, 22],
        aday: [12, 13, 23, 24, 25],
        acilim: [19, 20, 21, 22],
        agirlik: [8, 9, 10, 11],
        tahmin: [26, 27, 28],
        bellek: [15, 16, 17],
        ozet: [19, 21, 22],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torch import nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'V = len(SOZLUK)',
        'm = nn.ModuleDict({',
        "    'gomme': nn.Embedding(V, 16),",
        "    'rnn': nn.RNN(16, 16,",
        '        batch_first=True),',
        "    'cikis': nn.Linear(16, V)})",
        'sd = m.state_dict()',
        'for k in sd:',
        '    sd[k] = torch.tensor(',
        '        AGIRLIK[k]).view_as(sd[k])',
        'm.load_state_dict(sd)',
        '',
        "c = ['.'] + CUMLELER[{cumle:t}]",
        'ids = torch.tensor(',
        '    [[SOZLUK.index(w) for w in c]])',
        'n = min({adim:t}, len(c) - 1)',
        'with torch.no_grad():',
        "    x = m['gomme'](ids[:, :n])",
        "    y, h = m['rnn'](x)",
        "    p = m['cikis'](y).softmax(-1)",
        'deger, en = p[0, -1].topk(3)',
        'print([SOZLUK[i] for i in en])',
        'print(deger)',
      ],
      isaret: {
        gomme: [7, 22],
        gizli: [8, 9, 23],
        aday: [10, 24],
        acilim: [23],
        agirlik: [8, 9, 11, 12, 13, 14, 15],
        tahmin: [25, 26, 27],
        bellek: [17, 18, 19, 20],
        ozet: [23],
      },
    },
  },
});
