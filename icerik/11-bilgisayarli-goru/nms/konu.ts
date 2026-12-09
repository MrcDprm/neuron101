import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { iou, nms, TESPIT } from '@/lib/goru.ts';
import { etiketSec, kutuYamasi, resimYeri, tuvalAdres, type Yer } from '@/lib/goru-sahnesi.ts';
import { BOY, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';
import { tekIleri, type HucreTahmini } from '@/lib/tespit.ts';

// Non-maximum suppression: tek aşamalı ağın bir tuvalde verdiği ham kutular güvene göre sıralanır; en güvenilir
// kutu tutulur, onunla IoU'su eşiği geçen kutular elenir ve sıradaki kutuyla sürer. Varsayılan tuval 6'da ağ,
// güven eşiği 0,5 iken 8'i kaçırır. Eşik 0,04'e inince 8 de bulunur ama ham kutu sayısı 2'den 7'ye çıkar: 5'e bir,
// 1'e üç, 8'e iki kutu ve 5'in üstüne bir 7 kutusu. IoU eşiği 0,3 fazlaların hepsini eler ve her rakama bir kutu
// kalır; eşik 0,5'e çıkınca 1'in üç kutusu da kalır, 0,6'da 5'in üstündeki 7 de kalır.
const VARSAYILAN = { tuval: 6, guven: 0.04, esik: 0.3 } as const;
// Ham kutuların listesi sağda en çok bu kadar çubukla gösterilir; altı tuvalin hiçbiri en küçük güven eşiğinde
// bundan fazla kutu vermez.
const EN_COK_CUBUK = 9;
// Sahnede ayrıntısı gösterilen NMS turu; fazlası tek adımda toplanır.
const EN_COK_TUR = 4;
// Eşiğin iki ucunda kaç kutu kalacağı da söylenir.
export const UCLAR = [0.1, 0.9] as const;
// Sonuç tespit ölçütündeki gibi değerlendirilir: sınıf doğru ve gerçek kutuyla IoU 0,5 ya da üstü.
export const DOGRU_IOU = 0.5;

// Tek aşamalı ağın her tuvaldeki 36 hücre tahmini bir kez hesaplanır.
const HUCRELER: readonly (readonly HucreTahmini[])[] = TESPIT.map((t) => tekIleri(t.resim).hucreler);

const OLCEK = BOY / TESPIT[0]!.resim.n;
const SOL: Yer = { x: YER.sol.x, y: YER.sol.y, olcek: OLCEK };
const SAG: Yer = { x: YER.sag.x, y: YER.sag.y, olcek: OLCEK };
const CUBUK = { x: YER.sag.x + 10, y: 58, uzunluk: 150, enAlt: 268 } as const;

const kirp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function hesapla(g: Readonly<Record<string, number>>) {
  const tuval = kirp(Math.round(g['tuval'] ?? VARSAYILAN.tuval), 1, TESPIT.length);
  const guvenEsigi = kirp(Math.round((g['guven'] ?? VARSAYILAN.guven) * 100) / 100, 0.01, 0.9);
  const esik = kirp(Math.round((g['esik'] ?? VARSAYILAN.esik) * 20) / 20, 0, 0.9);
  const t = TESPIT[tuval - 1]!;
  // Adaylar güvene göre sıralı; eşit güvende hücre sırası korunur. nms de aynı sırayı kurar, dönen sıralar bu
  // listeye göredir.
  const adaylar = HUCRELER[tuval - 1]!.filter((h) => h.guven > guvenEsigi).sort((a, b) => b.guven - a.guven);
  const kutular = adaylar.map((h) => h.kutu);
  const guven = adaylar.map((h) => h.guven);
  const { tutulan, adimlar } = nms(kutular, guven, esik);
  const sonuc = tutulan.map((i) => adaylar[i]!);
  // Tutulan kutular güven sırasıyla gerçek kutulara eşlenir; eşlenmeyen kutu fazla, eşlenmeyen rakam kaçandır.
  const kalan = [...t.gercek];
  const eslesen: boolean[] = [];
  for (const s of sonuc) {
    const j = kalan.findIndex((x) => x.sinif === s.sinif && iou(x.kutu, s.kutu) >= DOGRU_IOU);
    eslesen.push(j >= 0);
    if (j >= 0) kalan.splice(j, 1);
  }
  const dogru = eslesen.filter(Boolean).length;
  const uclar = UCLAR.map((e) => nms(kutular, guven, e).tutulan.length);
  return { tuval, guvenEsigi, esik, t, adaylar, tutulan, adimlar, sonuc, dogru, fazla: sonuc.length - dogru, kacan: kalan.length, uclar };
}

const etiketOf = (h: HucreTahmini) => `${h.sinif} ${h.guven.toFixed(2)}`;

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const r = h.t.resim;
  const n = h.adaylar.length;
  const deger = {
    tuval: h.tuval,
    guvenEsigi: h.guvenEsigi,
    esik: h.esik,
    rakam: h.t.gercek.length,
    ham: n,
    tur: h.adimlar.length,
    az: h.uclar[0]!,
    cok: h.uclar[1]!,
    ucAz: UCLAR[0],
    ucCok: UCLAR[1],
  };
  const hesap = { kalan: h.sonuc.length, dogru: h.dogru, fazla: h.fazla, kacan: h.kacan };

  // Sol tuvalde her ham kutunun adı h ve güven sırası; sağdaki çubuk da aynı sırayla.
  const etiketVar = etiketSec(h.tutulan.map((i) => ({ kutu: h.adaylar[i]!.kutu, yer: SOL, etiket: etiketOf(h.adaylar[i]!), sinir: r })));
  const solEtiket = new Map(h.tutulan.map((i, k) => [i, etiketVar[k] ? etiketOf(h.adaylar[i]!) : '']));
  const kutu = (i: number, tur: 'oneri' | 'tahmin' | 'elenen') => kutuYamasi(`h${i}`, h.adaylar[i]!.kutu, SOL, tur, tur === 'tahmin' ? (solEtiket.get(i) ?? '') : '', r);
  const gosterilen = Math.min(n, EN_COK_CUBUK);
  const aralik = gosterilen > 1 ? Math.min(24, (CUBUK.enAlt - 14 - CUBUK.y) / (gosterilen - 1)) : 0;
  const cubuk = (i: number, vurgu: number): StatePatch =>
    i < gosterilen ? { [`cubuk-${i}`]: { x: CUBUK.x, y: CUBUK.y + i * aralik, uzunluk: CUBUK.uzunluk, deger: h.adaylar[i]!.guven, etiket: String(h.adaylar[i]!.sinif), vurgu } } : {};
  const cubukSil = (i: number): StatePatch => (i < gosterilen ? { [`cubuk-${i}`]: null } : {});
  const alt = (anahtar: string) => yazi('alt', 280, anahtar, 300);
  const gercekler = (onek: string, yer: Yer): StatePatch => Object.assign({}, ...h.t.gercek.map((x, j) => kutuYamasi(`${onek}${j}`, x.kutu, yer, 'gercek')));
  const gercekSil = (onek: string): StatePatch => Object.fromEntries(h.t.gercek.map((_, j) => [`kutu-${onek}${j}`, null]));

  const steps: Step[] = [
    {
      id: 'tuval',
      duration: 900,
      patch: { ...resimYeri('sol', r, SOL, tuvalAdres(r)), ...gercekler('g', SOL), ...yazi('sol', ORTA.sol, 'tuval'), ...alt('gercek') },
    },
  ];
  if (n === 0) {
    steps.push({ id: 'ham-yok', duration: 1000, patch: { ...gercekSil('g'), ...alt('hamYok') } });
    steps.push({ id: 'ozet', duration: 500 });
    return { timeline: { initial: { deger, hesap }, steps } };
  }
  steps.push(
    {
      id: 'ham',
      duration: 1100,
      patch: {
        ...gercekSil('g'),
        ...Object.assign({}, ...h.adaylar.map((_, i) => kutu(i, 'oneri'))),
        ...Object.assign({}, ...h.adaylar.map((_, i) => cubuk(i, 0))),
        ...yazi('sag', ORTA.sag, 'sirali'),
        ...alt('ham'),
        ...yazi('lejant', 280, 'lejantAday', 326),
      },
    },
    { id: 'sirala', duration: 1000, patch: { ...cubuk(0, 1), ...alt('sirala') } },
  );

  // NMS turları: her turda listenin başındaki kutu tutulur, onunla IoU'su eşiği geçenler elenir.
  const turAdimi = (adimlar: typeof h.adimlar): StatePatch =>
    Object.assign({}, ...adimlar.flatMap((a) => [kutu(a.tutulan, 'tahmin'), cubuk(a.tutulan, 1), ...a.elenen.flatMap((e) => [kutu(e, 'elenen'), cubukSil(e)])]));
  const ayrintili = h.adimlar.slice(0, EN_COK_TUR);
  // Önceki turlarda tutulan ya da elenen kutular listeden çıkmıştır.
  const cikan = new Set<number>();
  ayrintili.forEach((a, k) => {
    const t = h.adaylar[a.tutulan]!;
    cikan.add(a.tutulan);
    // Bu turun başında listede kalan kutular içinde tutulan kutuya en çok binenin IoU'su.
    const enYakin = Math.max(0, ...h.adaylar.map((x, j) => (cikan.has(j) ? 0 : iou(t.kutu, x.kutu))));
    a.elenen.forEach((e) => cikan.add(e));
    steps.push({
      id: `${a.elenen.length > 0 ? 'tur' : 'tur-bos'}@${k + 1}`,
      duration: 1100,
      patch: {
        ...turAdimi([a]),
        ...alt('tur'),
        deger: { sira: k + 1, tSinif: t.sinif, tGuven: t.guven, elenen: a.elenen.length, enYakin },
      },
    });
  });
  const kalanTur = h.adimlar.slice(EN_COK_TUR);
  if (kalanTur.length > 0) {
    steps.push({
      id: 'kalan',
      duration: 1100,
      patch: { ...turAdimi(kalanTur), ...alt('kalan'), deger: { kalanTur: kalanTur.length, kalanElenen: kalanTur.reduce((s, a) => s + a.elenen.length, 0) } },
    });
  }

  // Sonuç: sağda aynı tuval, yalnızca tutulan kutular ve gerçek kutular.
  const sagEtiket = etiketSec(h.sonuc.map((s) => ({ kutu: s.kutu, yer: SAG, etiket: etiketOf(s), sinir: r })));
  steps.push(
    {
      id: h.kacan > 0 ? 'sonuc-kacan' : h.fazla > 0 ? 'sonuc-fazla' : 'sonuc',
      duration: 1200,
      patch: {
        ...Object.fromEntries(Array.from({ length: gosterilen }, (_, i) => [`cubuk-${i}`, null])),
        ...resimYeri('sag', r, SAG, tuvalAdres(r)),
        ...gercekler('sg', SAG),
        ...Object.assign({}, ...h.sonuc.map((s, i) => kutuYamasi(`s${i}`, s.kutu, SAG, 'tahmin', sagEtiket[i] ? etiketOf(s) : '', r))),
        ...yazi('sag', ORTA.sag, 'nmsSonrasi'),
        ...alt('sonuc'),
        ...yazi('lejant', 280, 'lejantSonuc', 326),
      },
    },
    { id: 'esik', duration: 1100, patch: { ...alt('esik') } },
    { id: 'ozet', duration: 500 },
  );
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'bilgisayarli-goru',
  slug: 'nms',
  sira: 4,
  sahne: { tur: 'piksel' },
  onKosul: ['bilgisayarli-goru/iou'],
  ilgili: ['bilgisayarli-goru/tek-asamali-tespit', 'bilgisayarli-goru/iki-asamali-tespit', 'bilgisayarli-goru/nesne-takibi'],
  girdiler: [
    { id: 'tuval', min: 1, max: TESPIT.length, adim: 1, varsayilan: VARSAYILAN.tuval },
    { id: 'guven', min: 0.01, max: 0.9, adim: 0.01, varsayilan: VARSAYILAN.guven },
    { id: 'esik', min: 0, max: 0.9, adim: 0.05, varsayilan: VARSAYILAN.esik },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.adaylar.length, ...h.sonuc.flatMap((s) => [...s.kutu, s.sinif, s.guven])];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'def iou(a, b):',
        '    x1 = max(a[0], b[0])',
        '    y1 = max(a[1], b[1])',
        '    x2 = min(a[2], b[2])',
        '    y2 = min(a[3], b[3])',
        '    w = max(0, x2 - x1)',
        '    h = max(0, y2 - y1)',
        '    ke = w * h',
        '    sa = (a[2] - a[0]) * (a[3] - a[1])',
        '    sb = (b[2] - b[0]) * (b[3] - b[1])',
        '    return ke / (sa + sb - ke)',
        '',
        'def nms(kutu, guven, esik):',
        '    sira = sorted(range(len(guven)),',
        '        key=lambda i: -guven[i])',
        '    tutulan = []',
        '    while sira:',
        '        i = sira.pop(0)',
        '        tutulan.append(i)',
        '        sira = [j for j in sira if',
        '                iou(kutu[i], kutu[j])',
        '                <= esik]',
        '    return tutulan',
        '',
        'K, G, S = HAM[{tuval:t} - 1]',
        'aday = [i for i in range(36)',
        '        if G[i] > {guven}]',
        'k = [K[i] for i in aday]',
        'g = [G[i] for i in aday]',
        't = nms(k, g, {esik})',
        'for i in t:',
        '    print(S[aday[i]], round(g[i], 2))',
      ],
      isaret: {
        tuval: [25],
        'ham-yok': [26, 27],
        ham: [26, 27, 28, 29],
        sirala: [14, 15],
        tur: [18, 19, 20, 21, 22],
        'tur-bos': [18, 19, 20, 21, 22],
        kalan: [17, 18, 19, 20, 21, 22],
        sonuc: [30, 31, 32],
        'sonuc-fazla': [30, 31, 32],
        'sonuc-kacan': [30, 31, 32],
        esik: [20, 21, 22],
        ozet: [13, 23],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torchvision.ops import nms',
        '',
        'torch.set_default_dtype(torch.float64)',
        'K, G, S = HAM[{tuval:t} - 1]',
        'k = torch.tensor(K)',
        'g = torch.tensor(G)',
        's = torch.tensor(S)',
        'aday = g > {guven}',
        'k, g, s = k[aday], g[aday], s[aday]',
        't = nms(k, g, {esik})',
        'print(s[t].tolist())',
        'print(g[t].round(decimals=2))',
      ],
      isaret: {
        tuval: [5, 6, 7, 8],
        'ham-yok': [9, 10],
        ham: [9, 10],
        sirala: [11],
        tur: [11],
        'tur-bos': [11],
        kalan: [11],
        sonuc: [12, 13],
        'sonuc-fazla': [12, 13],
        'sonuc-kacan': [12, 13],
        esik: [11],
        ozet: [2, 11],
      },
    },
  },
});
