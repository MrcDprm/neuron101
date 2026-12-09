import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Girdi, type Uretim } from '@/lib/konu.ts';
import TEK from '@/lib/goru-tek.json';
import { iou, oneriler, TESPIT, type Kutu } from '@/lib/goru.ts';
import { etiketSec, izleriSil, izYamasi, kutuYamasi, resimYeri, tuvalAdres, type Yer } from '@/lib/goru-sahnesi.ts';
import { BOY, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';
import type { Resim } from '@/lib/goruntu.ts';
import { mimariSeridi } from '@/lib/evrisimli-sahnesi.ts';
import type { AsamaSonucu } from '@/lib/mimari.ts';
import { HUCRE, IZGARA, TEK_OLCUT, tekAsamali, type HucreTahmini } from '@/lib/tespit.ts';
import type { TensorTuru } from '@/components/sahneler/PikselSahnesi.tsx';

// Tek aşamalı tespit: küçük ağ 48 × 48 tuvale bir kez bakar ve 6 × 6 hücrenin her biri için 15 sayı verir: nesne
// olasılığı, kutunun merkezi, eni ve boyu, 10 sınıfın olasılığı. Güveni eşiği geçen kutular NMS'ten geçer.
// Varsayılan tuval 1'de üç rakam var ve güven eşiği 0,5'te dördüncü bir kutu çıkar: alttaki 7'nin merkezi iki hücrenin
// sınırında, iki hücre de kutu verir ve NMS birini eler. Varsayılan hücre o 7'nin kutusunu veren hücredir. Tuval 0
// kullanıcının çizimidir: 24 × 24'lük kaba bir ızgara, her hücresi tuvalde 2 × 2 piksel kalem.
const VARSAYILAN = { tuval: 1, hucre: 28, guven: 0.5 } as const;
export const NMS_ESIGI = 0.3;
export const DOGRU_IOU = 0.5;
const KENAR = TESPIT[0]!.resim.n;
// Çizim ızgarası: kalın kalem. 48 × 48 hücreye tek tek çizmek zor; 2 piksellik kalemle ağ rakamları hala tanır,
// 3 ve 4 piksellik kalemlerle hazır tuvallerdeki rakamların yarısından çoğu kaçtı.
export const CIZIM = 24;
const KALIN = KENAR / CIZIM;
// Hazır tuval çizime çevrilirken 2 × 2 bloğun en koyu pikseli bu değeri geçerse blok kalemle doldurulur. Altı tuvalin
// 14 rakamından 12'si bu çevirmeden sonra da bulunuyor.
const KABA_ESIK = 140;

// Çizim, satır başına bir gizli girdidir: 24 hücrenin her biri sayının bir biti, sütun c için 2^c. Hücre başına bir
// girdi 576 girdi ederdi; satır başına 24 girdi panelde de testlerde de hafiftir.
const satirId = (s: number) => `s${s}`;
const kirp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// Hazır tuvalin kaba çizime çevrilmiş hali: 24 × 24, 1 kalem.
function kaba(r: Resim): number[] {
  return Array.from({ length: CIZIM * CIZIM }, (_, i) => {
    const [s, c] = [Math.floor(i / CIZIM), i % CIZIM];
    let enKoyu = 0;
    for (let a = 0; a < KALIN; a++) for (let b = 0; b < KALIN; b++) enKoyu = Math.max(enKoyu, r.v[(s * KALIN + a) * KENAR + c * KALIN + b]!);
    return enKoyu > KABA_ESIK ? 1 : 0;
  });
}
const satirlar = (bit: readonly number[]): number[] =>
  Array.from({ length: CIZIM }, (_, s) => bit.slice(s * CIZIM, (s + 1) * CIZIM).reduce((t, b, c) => t + (b ? 2 ** c : 0), 0));
const KABA = TESPIT.map((t) => satirlar(kaba(t.resim)));
const cizimGirdisi = (satir: readonly number[]): Record<string, number> => Object.fromEntries(satir.map((v, s) => [satirId(s), v]));
const satirOf = (g: Readonly<Record<string, number>>, s: number) => Math.round(g[satirId(s)] ?? KABA[VARSAYILAN.tuval - 1]![s] ?? 0);
const cizimOf = (g: Readonly<Record<string, number>>): number[] =>
  Array.from({ length: CIZIM * CIZIM }, (_, i) => (satirOf(g, Math.floor(i / CIZIM)) >> i % CIZIM) & 1);
// Çizimin 48 × 48 tuvali: her ızgara hücresi 2 × 2 piksel, kalem 255.
function cizimResmi(bit: readonly number[]): Resim {
  const v = Array.from({ length: KENAR * KENAR }, (_, i) => (bit[Math.floor(Math.floor(i / KENAR) / KALIN) * CIZIM + Math.floor((i % KENAR) / KALIN)] ? 255 : 0));
  return { n: KENAR, m: KENAR, v };
}

// Ağın hesabı her tuval ve güven eşiği için bir kez yapılır: test ve sürükleme aynı girdiyle tekrar tekrar sorar.
const HAFIZA = new Map<string, ReturnType<typeof tekAsamali>>();
function sonucOf(anahtar: string, r: Resim, guvenEsigi: number) {
  const k = `${anahtar}|${guvenEsigi}`;
  let s = HAFIZA.get(k);
  if (!s) {
    if (HAFIZA.size > 200) HAFIZA.clear();
    s = tekAsamali(r, guvenEsigi, NMS_ESIGI);
    HAFIZA.set(k, s);
  }
  return s;
}

// Mimari: her aşamanın çıktı şekli ve parametre sayısı; parametreler ağırlık dosyasından sayılır.
const A = TEK.agirlik as Record<string, number[]>;
const p = (ad: string) => (A[`${ad}.weight`]?.length ?? 0) + (A[`${ad}.bias`]?.length ?? 0);
export const PARAMETRE = Object.values(A).reduce((t, v) => t + v.length, 0);
const ASAMALAR: AsamaSonucu[] = [
  { ad: 'girdi', sekil: [1, 48, 48], parametre: 0 },
  { ad: 'c1', sekil: [8, 48, 48], parametre: p('c1') },
  { ad: 'p1', sekil: [8, 24, 24], parametre: 0 },
  { ad: 'c2', sekil: [16, 24, 24], parametre: p('c2') },
  { ad: 'p2', sekil: [16, 12, 12], parametre: 0 },
  { ad: 'c3', sekil: [16, 12, 12], parametre: p('c3') },
  { ad: 'p3', sekil: [16, 6, 6], parametre: 0 },
  { ad: 'c4', sekil: [16, 6, 6], parametre: p('c4') },
  { ad: 'bas', sekil: [15, 6, 6], parametre: p('bas') },
];
const TURLER: TensorTuru[] = ['girdi', 'conv', 'pool', 'conv', 'pool', 'conv', 'pool', 'conv', 'conv'];
// Çarpma sayısı: evrişim katmanında çıktı pikseli × giriş kanalı × çekirdek alanı.
const carpim = (c: number, h: number, w: number, giris: number, k: number) => c * h * w * giris * k * k;
export const TEK_CARPIM = carpim(8, 48, 48, 1, 3) + carpim(16, 24, 24, 8, 3) + carpim(16, 12, 12, 16, 3) + carpim(16, 6, 6, 16, 3) + carpim(15, 6, 6, 16, 1);
// İki aşamalı konunun öneri sınıflayıcısı: 16 × 16 kırpıntı, dolgusuz 3 × 3 evrişim 8 kanal, pooling, 3 × 3 evrişim
// 16 kanal, 400 özellikten 11 sınıf ve 4 kutu düzeltmesi.
export const ONERI_CARPIM = carpim(8, 14, 14, 1, 3) + carpim(16, 5, 5, 8, 3) + 400 * (11 + 4);

const OLCEK = BOY / KENAR;
const SOL: Yer = { x: YER.sol.x, y: YER.sol.y, olcek: OLCEK };
const HARITA = { x: YER.sag.x, y: YER.sag.y, h: BOY / IZGARA } as const;
const CUBUK = { x: YER.sag.x + 10, y: 64, aralik: 20, uzunluk: 150 } as const;
const SERIT = { x: YER.sag.x, y: 100, w: BOY, h: 120 } as const;

export function hesapla(g: Readonly<Record<string, number>>) {
  const tuval = kirp(Math.round(g['tuval'] ?? VARSAYILAN.tuval), 0, TESPIT.length);
  const hucre = kirp(Math.round(g['hucre'] ?? VARSAYILAN.hucre), 0, IZGARA * IZGARA - 1);
  const guvenEsigi = kirp(Math.round((g['guven'] ?? VARSAYILAN.guven) * 100) / 100, 0.01, 0.95);
  const cizim = tuval === 0 ? cizimOf(g) : null;
  const r = cizim ? cizimResmi(cizim) : TESPIT[tuval - 1]!.resim;
  const gercek = tuval === 0 ? [] : TESPIT[tuval - 1]!.gercek;
  const s = sonucOf(cizim ? `0:${cizim.join('')}` : String(tuval), r, guvenEsigi);
  const secili = s.hucreler[hucre]!;
  // Tutulan kutular güven sırasıyla gerçek kutulara eşlenir: sınıf doğru ve IoU 0,5 ya da üstü.
  const kalan = [...gercek];
  let dogru = 0;
  for (const t of s.sonuc) {
    const j = kalan.findIndex((x) => x.sinif === t.sinif && iou(x.kutu, t.kutu) >= DOGRU_IOU);
    if (j >= 0) {
      kalan.splice(j, 1);
      dogru++;
    }
  }
  return { tuval, hucre, guvenEsigi, cizim, r, gercek, ...s, secili, dogru, yanlis: s.sonuc.length - dogru, kacan: kalan.length };
}

const etiketOf = (h: HucreTahmini) => `${h.sinif} ${h.guven.toFixed(2)}`;

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const c = h.secili;
  const [satir, sutun] = [Math.floor(h.hucre / IZGARA), h.hucre % IZGARA];
  const oneri = oneriler(h.r).length;
  const deger = {
    tuval: h.tuval,
    hucre: h.hucre,
    satir,
    sutun,
    rakam: h.gercek.length,
    parametre: PARAMETRE,
    nesne: c.nesne,
    ox: c.yer[0],
    oy: c.yer[1],
    ow: c.yer[2],
    oh: c.yer[3],
    sinif: c.sinif,
    psinif: c.olasilik[c.sinif]!,
    hguven: c.guven,
    cx: (c.kutu[0] + c.kutu[2]) / 2,
    cy: (c.kutu[1] + c.kutu[3]) / 2,
    en: c.kutu[2] - c.kutu[0],
    boy: c.kutu[3] - c.kutu[1],
    guvenEsigi: h.guvenEsigi,
    nmsEsigi: NMS_ESIGI,
    hucreBoyu: HUCRE,
    oneri,
    tekCarpim: TEK_CARPIM,
    oneriCarpim: oneri * ONERI_CARPIM,
    olcutDogru: TEK_OLCUT.dogru,
    olcutYanlis: TEK_OLCUT.yanlis,
    olcutKacan: TEK_OLCUT.kacan,
    olcutRakam: TEK_OLCUT.dogru + TEK_OLCUT.kacan,
  };
  const hesap = { aday: h.adaylar.length, kalan: h.sonuc.length, dogru: h.dogru, yanlis: h.yanlis, kacan: h.kacan };

  const alt = (anahtar: string) => yazi('alt', 280, anahtar, 300);
  const alt2 = (anahtar: string) => yazi('alt2', 280, anahtar, 326);
  // Sol: hazır tuvalin resmi ya da kullanıcının çizdiği ızgara.
  const sol: StatePatch = h.cizim
    ? { 'izgara-cizim': { x: SOL.x, y: SOL.y, h: BOY / CIZIM, n: CIZIM, v: h.cizim.join(','), mod: 'ikili', dokun: 'p' } }
    : resimYeri('sol', h.r, SOL, tuvalAdres(h.r));
  const gercekler = (): StatePatch => Object.assign({}, ...h.gercek.map((x, j) => kutuYamasi(`g${j}`, x.kutu, SOL, 'gercek')));
  const gercekSil: StatePatch = Object.fromEntries(h.gercek.map((_, j) => [`kutu-g${j}`, null]));
  // Izgara çizgileri: üç satır ve üç sütun şeridi; kenarları 8 piksellik bütün çizgileri bir kez çizer.
  const cizgiler: StatePatch = Object.assign(
    {},
    ...[0, 2, 4].flatMap((k) => [
      kutuYamasi(`z${k}`, [0, k * HUCRE, KENAR, (k + 1) * HUCRE], SOL, 'elenen'),
      kutuYamasi(`z${k + 1}`, [k * HUCRE, 0, (k + 1) * HUCRE, KENAR], SOL, 'elenen'),
    ]),
  );
  const cizgiSil: StatePatch = Object.fromEntries(Array.from({ length: 6 }, (_, k) => [`kutu-z${k}`, null]));
  const hucreKutusu: Kutu = [sutun * HUCRE, satir * HUCRE, (sutun + 1) * HUCRE, (satir + 1) * HUCRE];
  // Sorumlu hücreler: gerçek kutusunun merkezi o hücreye düşen rakamlar. Eğitimde yalnızca bu hücrelere kutu öğretildi.
  const merkezler = h.gercek.map((x) => [(x.kutu[0] + x.kutu[2]) / 2, (x.kutu[1] + x.kutu[3]) / 2] as const);
  const sorumlu = Array.from({ length: IZGARA * IZGARA }, (_, i) => (merkezler.some(([x, y]) => Math.floor(y / HUCRE) * IZGARA + Math.floor(x / HUCRE) === i) ? 1 : 0));
  const harita: StatePatch = {
    'izgara-harita': {
      ...HARITA,
      n: IZGARA,
      mod: 'gri',
      v: h.hucreler.map((x) => Number(x.guven.toFixed(3))).join(','),
      sayi: h.hucreler.map((x) => (x.guven >= 0.005 ? x.guven.toFixed(2) : '')).join(','),
      vurgu: h.hucre,
      dokun: 'h',
    },
  };
  const cubuklar: StatePatch = Object.fromEntries(
    c.olasilik.map((v, i) => [`cubuk-${i}`, { x: CUBUK.x, y: CUBUK.y + i * CUBUK.aralik, uzunluk: CUBUK.uzunluk, deger: v, etiket: String(i), vurgu: i === c.sinif ? 1 : 0 }]),
  );
  const cubukSil: StatePatch = Object.fromEntries(c.olasilik.map((_, i) => [`cubuk-${i}`, null]));
  const serit = mimariSeridi(ASAMALAR, TURLER, SERIT, ASAMALAR.length - 1);
  const seritSil: StatePatch = Object.fromEntries(ASAMALAR.map((_, i) => [`tensor-${i}`, null]));
  const adayKutulari = (tur: (i: number) => 'oneri' | 'tahmin' | 'elenen', etiket: (i: number) => string): StatePatch =>
    Object.assign({}, ...h.adaylar.map((a, i) => kutuYamasi(`a${i}`, a.kutu, SOL, tur(i), etiket(i), h.r)));
  // NMS'ten sonra tutulanlar kırmızı ve etiketli, elenenler soluk.
  const tutulan = new Set(h.sonuc.map((s) => h.adaylar.indexOf(s)));
  const etiketVar = etiketSec(h.sonuc.map((s) => ({ kutu: s.kutu, yer: SOL, etiket: etiketOf(s), sinir: { n: KENAR, m: KENAR } })));
  const etiketli = new Map(h.sonuc.map((s, k) => [h.adaylar.indexOf(s), etiketVar[k] ? etiketOf(s) : '']));
  const cizim = h.tuval === 0;
  const aday = h.adaylar.length;

  const steps: Step[] = [
    {
      id: cizim ? 'tuval-cizim' : 'tuval',
      duration: 900,
      patch: { ...sol, ...gercekler(), ...yazi('sol', ORTA.sol, cizim ? 'cizim' : 'tuval'), ...alt(cizim ? 'cizimAlt' : 'tuvalAlt') },
    },
    {
      id: cizim ? 'izgara-cizim' : 'izgara',
      duration: 1100,
      patch: {
        ...cizgiler,
        ...Object.assign({}, ...merkezler.map((m, j) => izYamasi(`m${j}`, [m], SOL, 0))),
        ...(cizim ? {} : { 'izgara-sorumlu': { ...HARITA, n: IZGARA, mod: 'sinif', v: sorumlu.join(',') }, ...yazi('sag', ORTA.sag, 'sorumlu') }),
        ...alt('izgaraAlt'),
      },
    },
    {
      id: 'mimari',
      duration: 1100,
      patch: {
        ...izleriSil('m', merkezler.length),
        'izgara-sorumlu': null,
        ...serit,
        ...yazi('sag', ORTA.sag, 'mimari'),
        ...alt('mimariAlt'),
      },
    },
    {
      id: c.guven > h.guvenEsigi ? 'hucre' : 'hucre-bos',
      duration: 1200,
      patch: {
        ...seritSil,
        ...gercekSil,
        ...kutuYamasi('hucre', hucreKutusu, SOL, 'oneri'),
        ...kutuYamasi('secili', c.kutu, SOL, c.guven > h.guvenEsigi ? 'tahmin' : 'elenen', etiketOf(c), h.r),
        ...izYamasi('merkez', [[(c.kutu[0] + c.kutu[2]) / 2, (c.kutu[1] + c.kutu[3]) / 2]], SOL, 0),
        ...cubuklar,
        ...yazi('sag', ORTA.sag, 'siniflar'),
        ...alt('cikti'),
        ...alt2('kutuAlt'),
      },
    },
    {
      id: 'harita',
      duration: 1100,
      patch: { ...cubukSil, 'kutu-secili': null, 'iz-merkez': null, 'yazi-alt2': null, ...harita, ...yazi('sag', ORTA.sag, 'harita'), ...alt('haritaAlt') },
    },
    {
      id: aday > 0 ? 'esik' : 'esik-yok',
      duration: 1100,
      patch: { ...cizgiSil, 'kutu-hucre': null, ...adayKutulari(() => 'oneri', () => ''), ...alt('esikAlt') },
    },
  ];
  if (aday > 0) {
    steps.push({
      id: 'nms',
      duration: 1100,
      patch: { ...adayKutulari((i) => (tutulan.has(i) ? 'tahmin' : 'elenen'), (i) => etiketli.get(i) ?? ''), ...alt('nmsAlt') },
    });
  }
  steps.push(
    {
      id: cizim ? 'sonuc-cizim' : h.kacan > 0 || h.yanlis > 0 ? 'sonuc-kacan' : 'sonuc',
      duration: 1200,
      patch: { ...gercekler(), ...alt(cizim ? 'sonucCizim' : 'sonucAlt'), ...(cizim ? {} : alt2('lejant')) },
    },
    {
      id: 'karsilastir',
      duration: 1200,
      patch: {
        'izgara-harita': null,
        'yazi-alt2': null,
        ...yazi('sag', ORTA.sag, 'maliyet'),
        ...yazi('r1', ORTA.sag, 'tekBaslik', 100),
        ...yazi('r2', ORTA.sag, 'tekSayi', 124),
        ...yazi('r3', ORTA.sag, 'ikiBaslik', 176),
        ...yazi('r4', ORTA.sag, 'ikiSayi', 200),
        ...alt('carpimAlt'),
      },
    },
    { id: 'ozet', duration: 500 },
  );
  return { timeline: { initial: { deger, hesap }, steps } };
}

const cizimGirdileri: Girdi[] = Array.from({ length: CIZIM }, (_, s) => ({
  id: satirId(s),
  min: 0,
  max: 2 ** CIZIM - 1,
  adim: 1,
  varsayilan: KABA[VARSAYILAN.tuval - 1]![s] ?? 0,
  gizli: true,
}));

export default konuTanimla({
  unite: 'bilgisayarli-goru',
  slug: 'tek-asamali-tespit',
  sira: 6,
  sahne: { tur: 'piksel' },
  onKosul: ['bilgisayarli-goru/nms', 'evrisimli-aglar/pooling'],
  ilgili: ['bilgisayarli-goru/iki-asamali-tespit', 'bilgisayarli-goru/iou', 'bilgisayarli-goru/anlamsal-segmentasyon'],
  girdiler: [
    { id: 'tuval', min: 0, max: TESPIT.length, adim: 1, varsayilan: VARSAYILAN.tuval },
    { id: 'hucre', min: 0, max: IZGARA * IZGARA - 1, adim: 1, varsayilan: VARSAYILAN.hucre },
    { id: 'guven', min: 0.01, max: 0.95, adim: 0.01, varsayilan: VARSAYILAN.guven },
    ...cizimGirdileri,
  ],
  // Çiz ve Sil kalemleri çizim ızgarasında hücreyi doldurur ya da boşaltır; güven haritasına dokunmak hücreyi seçer.
  kalemler: ['ciz', 'sil'],
  boya: (hedef, kalem, g) => {
    const p = /^p(\d+)$/.exec(hedef);
    if (p) {
      const [s, bit] = [Math.floor(Number(p[1]) / CIZIM), 1 << Number(p[1]) % CIZIM];
      const v = satirOf(g, s);
      return { [satirId(s)]: kalem === 'sil' ? v & ~bit : v | bit };
    }
    const h = /^h(\d+)$/.exec(hedef);
    return h ? { hucre: Number(h[1]) } : {};
  },
  // Tuval 0'a geçilince çizim, önceki hazır tuvalin kaba haliyle başlar; üstüne çizilir ya da silinir.
  uyarla: (eski, yeni) => {
    const [t, te] = [Math.round(yeni['tuval'] ?? 0), Math.round(eski['tuval'] ?? 0)];
    return t === 0 && te !== 0 ? { ...yeni, ...cizimGirdisi(KABA[kirp(te, 1, TESPIT.length) - 1]!) } : { ...yeni };
  },
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      const c = h.secili;
      return [c.nesne, ...c.yer, ...c.olasilik, c.guven, c.sinif, ...c.kutu, h.adaylar.length, ...h.sonuc.flatMap((s) => [...s.kutu, s.sinif, s.guven])];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'import math',
        '',
        'def sig(z):',
        '    return 1 / (1 + math.exp(-z))',
        '',
        'y = ileri(resim({tuval:t}))',
        'aday = []',
        'for r in range(6):',
        '    for c in range(6):',
        '        z = [k[r][c] for k in y]',
        '        m = max(z[5:])',
        '        e = [math.exp(v - m)',
        '             for v in z[5:]]',
        '        s = e.index(max(e))',
        '        g = sig(z[0]) * e[s] / sum(e)',
        '        if g <= {guven}:',
        '            continue',
        '        x = (c + sig(z[1])) * 8',
        '        yy = (r + sig(z[2])) * 8',
        '        w = sig(z[3]) * 24',
        '        h = sig(z[4]) * 24',
        '        aday.append([x - w, yy - h,',
        '            x + w, yy + h, s, g])',
        '',
        'k = [a[:4] for a in aday]',
        'g = [a[5] for a in aday]',
        'for i in nms(k, g, 0.3):',
        '    print(aday[i][4], round(g[i], 2))',
      ],
      isaret: {
        tuval: [6],
        'tuval-cizim': [6],
        izgara: [8, 9],
        'izgara-cizim': [8, 9],
        mimari: [6],
        hucre: [10, 11, 12, 13, 14, 15, 18, 19, 20, 21],
        'hucre-bos': [10, 15, 16, 17],
        harita: [15],
        esik: [16, 17, 22, 23],
        'esik-yok': [16, 17],
        nms: [25, 26, 27],
        sonuc: [27, 28],
        'sonuc-kacan': [27, 28],
        'sonuc-cizim': [27, 28],
        karsilastir: [6],
        ozet: [6, 27],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'from collections import OrderedDict',
        'import torch',
        'from torch import nn',
        'from torchvision.ops import nms',
        '',
        'torch.set_default_dtype(torch.float64)',
        '',
        'def kat(g, c):',
        '    return nn.Conv2d(g, c, 3, 1, 1)',
        '',
        'ag = nn.Sequential(OrderedDict(',
        '    c1=kat(1, 8), r1=nn.ReLU(),',
        '    p1=nn.MaxPool2d(2),',
        '    c2=kat(8, 16), r2=nn.ReLU(),',
        '    p2=nn.MaxPool2d(2),',
        '    c3=kat(16, 16), r3=nn.ReLU(),',
        '    p3=nn.MaxPool2d(2),',
        '    c4=kat(16, 16), r4=nn.ReLU(),',
        '    bas=nn.Conv2d(16, 15, 1)))',
        'ag.load_state_dict({a: torch.tensor(v)',
        '    .reshape(ag.state_dict()[a].shape)',
        '    for a, v in AGIRLIK.items()})',
        'x = torch.tensor(resim({tuval:t})) / 255',
        'y = ag(x[None, None])[0].detach()',
        'o = y[5:].softmax(0)',
        'g = y[0].sigmoid() * o.amax(0)',
        'yer = y[1:5].sigmoid()',
        'i = torch.arange(6.)',
        'r, c = torch.meshgrid(i, i,',
        '    indexing="ij")',
        'cx = (c + yer[0]) * 8',
        'cy = (r + yer[1]) * 8',
        'w, h = yer[2] * 24, yer[3] * 24',
        'k = torch.stack([cx - w, cy - h,',
        '    cx + w, cy + h], -1)',
        'm = g > {guven}',
        't = nms(k[m], g[m], 0.3)',
        'print(o.argmax(0)[m][t].tolist())',
        'print(g[m][t].round(decimals=2))',
      ],
      isaret: {
        tuval: [23],
        'tuval-cizim': [23],
        izgara: [28, 29, 30],
        'izgara-cizim': [28, 29, 30],
        mimari: [11, 12, 13, 14, 15, 16, 17, 18, 19],
        hucre: [25, 26, 27, 31, 32, 33],
        'hucre-bos': [25, 26],
        harita: [26],
        esik: [36],
        'esik-yok': [36],
        nms: [37],
        sonuc: [38, 39],
        'sonuc-kacan': [38, 39],
        'sonuc-cizim': [38, 39],
        karsilastir: [24],
        ozet: [24, 37],
      },
    },
  },
});
