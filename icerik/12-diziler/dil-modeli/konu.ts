import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { BITIS, DILLER, kimlikler, sicaklikla, softmax, SOZLUK, type Dil } from '@/lib/dizi.ts';
import { ileri, metinUret, type TransformerYapisi } from '@/lib/transformer.ts';
import type { Agirlik } from '@/lib/yinelemeli.ts';
import { BANT, cubukYamasi, kartYamasi, kartYerleri, yaziYamasi, type Aday, type KartOgesi } from '@/lib/bant-sahnesi.ts';
import T from '@/lib/dizi-transformer.json';

// Dil modeli metni nasıl üretir: transformer dil modeli başlangıç kelimelerinden sonra sonraki token için bir
// olasılık dağılımı çıkarır; sıcaklık ve top-k bu dağılımı biçimlendirir, tohumlu üreteçten çekilen sayı bir token
// seçer, token diziye eklenir ve döngü sürer. Karar kaydı 008, bölüm 3. Hesabın tamamı src/lib/transformer.ts'teki
// metinUret'tir; her dilin kendi modeli vardır.
//
// Sıcaklık ölçümü, beş başlangıç ve 60 tohumda, üç ardışık tohumun aynı cümleyi yazdığı durumların sayısı:
// sıcaklık 0,1'de Türkçe 300'de 77, İngilizce 300'de 122; 0,01'de bile 238 ve 256. Bu modelde bazı adaylar
// neredeyse eşit olasılıklıdır: Türkçede aynı fiilin zamanları, eti yer ve eti yedi; İngilizcede water ve the water.
// Düşük sıcaklık bunları ayıramaz. Her seferinde aynı cümle yalnızca top-k 1 ile çıkar, 300'de 300.
// Sıcaklık 3'te top-k kapalıyken cümlelerin 300'de 189'u, top-k 3 iken 257'si sekiz token içinde noktayla biter.
//
// Varsayılan: küçük köpek, sıcaklık 1, top-k 3, tohum 12. İlk tokenda Türkçede ikinci aday, su, seçilir: model
// hep en olası tokenı seçmez. Top-k 3 iki dilde de çubuklardaki beş adaydan ikisini keser. Üç tohum iki dilde de üç farklı ama düzgün
// cümle yazar.

const Y: TransformerYapisi = { d: 16, bas: T.bas, blok: T.blok, ff: T.ff };
const AGIRLIK: Readonly<Record<Dil, Agirlik>> = { tr: T.tr.agirlik, en: T.en.agirlik };
export const PARAMETRE: Readonly<Record<Dil, number>> = {
  tr: Object.values(T.tr.agirlik).reduce((t, v) => t + v.length, 0),
  en: Object.values(T.en.agirlik).reduce((t, v) => t + v.length, 0),
};

// Paralel başlangıçlar. Model nokta ile başlayan dizilerle eğitildi: nokta yeni bir cümlenin başıdır.
export const BASLANGICLAR: readonly Readonly<Record<Dil, readonly string[]>>[] = [
  { tr: [BITIS, 'kedi'], en: [BITIS, 'the', 'cat'] },
  { tr: [BITIS, 'çocuklar'], en: [BITIS, 'the', 'children'] },
  { tr: [BITIS, 'küçük', 'köpek'], en: [BITIS, 'the', 'small', 'dog'] },
  { tr: [BITIS, 'öğretmen'], en: [BITIS, 'the', 'teacher'] },
  { tr: [BITIS, 'yaşlı', 'kuş'], en: [BITIS, 'the', 'old', 'bird'] },
];
const VARSAYILAN = { baslangic: 2, sicaklik: 1, topk: 3, tohum: 12 } as const;
// Üretilen token sayısı. Adım sayısı buna ve cümlenin nerede bittiğine bağlı değildir.
export const ADET = 8;
// Çubuklarda gösterilen aday sayısı; seçilen token bunların dışındaysa altına bir çubuk daha eklenir.
const ADAY = 5;
// Karşılaştırmadaki tohum sayısı: girilen tohum ve sonraki ikisi.
const TOHUM = 3;
// Karşılaştırmada cümle yazısının en çok karakter sayısı: küçük yazı sahnenin genişliğine sığsın.
const EN_UZUN_YAZI = 60;

const sinirla = (v: number | undefined, a: number, b: number, d: number) => Math.min(b, Math.max(a, v ?? d));

// Logitlere göre sıralı token numaraları; eşitlikte küçük numara önce.
const sirala = (z: readonly number[]) => z.map((_, i) => i).sort((a, b) => z[b]! - z[a]! || a - b);

function dilHesabi(dil: Dil, b: number, sicaklik: number, k: number, tohum: number) {
  const A = AGIRLIK[dil];
  const bas = kimlikler(dil, BASLANGICLAR[b]![dil]);
  const nokta = kimlikler(dil, [BITIS])[0]!;
  const uret = (t: number) => metinUret(A, Y, bas, ADET, sicaklik, k, t, T.enUzun);
  const r = uret(tohum);
  // İlk iki üretim adımı ayrıntılı: logitler, sıcaklık 1'deki ve sıcaklıktan sonraki dağılım, top-k'dan sonraki
  // dağılım, çekilen sayı ve seçilen token.
  const adimlar = [0, 1].map((n) => {
    const z = ileri(A, Y, r.dizi.slice(0, bas.length + n)).logit.at(-1)!;
    const s = sirala(z);
    const a = r.adimlar[n]!;
    const ham = softmax(z);
    const sicak = sicaklikla(z, sicaklik);
    const ilk = s.slice(0, ADAY);
    const goster = ilk.includes(a.secilen) ? ilk : [...ilk, a.secilen];
    const toplam = (p: readonly number[], idler: readonly number[]) => idler.reduce((t, i) => t + p[i]!, 0);
    return {
      z,
      ham,
      sicak,
      p: a.p,
      u: a.u,
      secilen: a.secilen,
      sira: s.indexOf(a.secilen) + 1,
      goster,
      enYuksek: ham[s[0]!]!,
      bes: toplam(ham, ilk),
      enYuksekSicak: sicak[s[0]!]!,
      besSicak: toplam(sicak, ilk),
      kesilen: 1 - toplam(sicak, s.filter((i) => a.p[i]! > 0)),
    };
  });
  // Gösterilen cümle: ilk noktaya kadar, en az iki token; nokta yoksa üretilen bütün tokenlar.
  const kes = (dizi: readonly number[]) => {
    const u = dizi.slice(bas.length);
    const j = u.indexOf(nokta);
    return j < 0 ? u : u.slice(0, Math.max(2, j + 1));
  };
  const uretilen = kes(r.dizi);
  const yazi = (dizi: readonly number[]) => {
    const kelimeler = [...BASLANGICLAR[b]![dil].slice(1), ...kes(dizi).map((i) => SOZLUK[dil][i]!)];
    let s = kelimeler.join(' ');
    while (s.length > EN_UZUN_YAZI) {
      kelimeler.pop();
      s = `${kelimeler.join(' ')} …`;
    }
    return s;
  };
  const cumleler = Array.from({ length: TOHUM }, (_, j) => yazi(j === 0 ? r.dizi : uret(tohum + j).dizi));
  return { bas, dizi: r.dizi, adimlar, uretilen, cumleler, farkli: new Set(cumleler).size };
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const baslangic = Math.round(sinirla(g['baslangic'], 0, BASLANGICLAR.length - 1, VARSAYILAN.baslangic));
  const sicaklik = Math.round(sinirla(g['sicaklik'], 0.1, 3, VARSAYILAN.sicaklik) * 10) / 10;
  const topk = Math.round(sinirla(g['topk'], 0, 10, VARSAYILAN.topk));
  const tohum = Math.round(sinirla(g['tohum'], 1, 100, VARSAYILAN.tohum));
  const diller = { tr: dilHesabi('tr', baslangic, sicaklik, topk, tohum), en: dilHesabi('en', baslangic, sicaklik, topk, tohum) };
  return { baslangic, sicaklik, topk, tohum, diller };
}

type Hesap = ReturnType<typeof hesapla>;
type DilSonucu = Hesap['diller'][Dil];

// --- Sahne ---

const BASLIK_Y = 34;
const KART_Y = 50;
// Kartların altında numara yok; satırlar sık.
const KART_SATIRI = 40;
const CUBUK = { x: 160, y: 136, uzunluk: 220 } as const;
const CUBUK_ADI_Y = 124;
const U = { x: 430, y: 147 } as const;
const ALT = { bir: 300, iki: 324 } as const;
// Karşılaştırmada her tohum iki satır: üstte tohum, altta cümle.
const TOHUM_SATIRI = { y: 70, ara: 20, satir: 64 } as const;

const ikiDil = (f: (d: Dil) => StatePatch): StatePatch => Object.assign({}, ...DILLER.map(f));
const baslik = (etiket: string) => yaziYamasi('baslik', BANT.sol, BASLIK_Y, etiket, { hiza: 'start', boy: 'kucuk' });
const alt = (bir: string, iki?: string): StatePatch => ({
  ...yaziYamasi('alt-bir', BANT.sol, ALT.bir, bir, { hiza: 'start', boy: 'kucuk' }),
  ...(iki ? yaziYamasi('alt-iki', BANT.sol, ALT.iki, iki, { hiza: 'start', boy: 'kucuk' }) : {}),
});

// Bant: başlangıç pembe, üretilen tokenlar mavi; son seçilen token kırmızı olabilir.
function bant(o: DilSonucu, dil: Dil, adet: number, sonKirmizi: boolean): StatePatch {
  const uretilen = o.dizi.slice(o.bas.length, o.bas.length + adet);
  const ogeler: KartOgesi[] = [
    ...o.bas.map((i): KartOgesi => ({ metin: SOZLUK[dil][i]!, alt: '', tur: 'girdi' })),
    ...uretilen.map((i, j): KartOgesi => ({ metin: SOZLUK[dil][i]!, alt: '', tur: sonKirmizi && j === adet - 1 ? 'secili' : 'yeni' })),
  ];
  return kartYamasi('dizi', dil, ogeler, kartYerleri(ogeler, BANT.sol, KART_Y, BANT.sag, KART_SATIRI));
}

type Dagilim = 'ham' | 'sicak' | 'p';

// Olasılık çubukları: en olası beş aday, logit sırasıyla. vurgu açıksa seçilen token kırmızıdır; beşin dışındaysa
// altında altıncı çubuk olarak görünür.
function cubuklar(o: DilSonucu, dil: Dil, n: number, dagilim: Dagilim, vurgu: boolean): StatePatch {
  const a = o.adimlar[n]!;
  const p = a[dagilim];
  const idler = vurgu ? a.goster : a.goster.slice(0, ADAY);
  const adaylar: Aday[] = idler.map((i) => ({ metin: SOZLUK[dil][i]!, deger: p[i]! }));
  return cubukYamasi('sonraki', dil, adaylar, CUBUK.x, CUBUK.y, CUBUK.uzunluk, undefined, vurgu ? idler.indexOf(a.secilen) : -1);
}

const cubukAdi = (etiket: string) => yaziYamasi('cubukAd', BANT.sol, CUBUK_ADI_Y, etiket, { hiza: 'start', boy: 'kucuk' });

function bantVeCubuk(h: Hesap, adet: number, n: number, dagilim: Dagilim, vurgu: boolean): StatePatch {
  return ikiDil((d) => ({ ...bant(h.diller[d], d, adet, vurgu), ...cubuklar(h.diller[d], d, n, dagilim, vurgu) }));
}

// Üç tohumun cümlesi alt alta; tohum yazısı iki dilde aynı, cümle dile göre.
function tohumSahnesi(h: Hesap): StatePatch {
  const adlar = ['tohumBir', 'tohumIki', 'tohumUc'];
  const parcalar = adlar.map((ad, j): StatePatch => {
    const y = TOHUM_SATIRI.y + j * TOHUM_SATIRI.satir;
    return {
      ...yaziYamasi(`tohum-${j}`, BANT.sol, y, ad, { hiza: 'start', boy: 'kucuk' }),
      ...ikiDil((d) => ({ [`yazi-cumle-${d}-${j}`]: { dil: d, x: BANT.sol + 12, y: y + TOHUM_SATIRI.ara, metin: h.diller[d].cumleler[j]!, hiza: 'start', boy: 'kucuk' } })),
    };
  });
  return Object.assign({}, ...parcalar);
}

interface Sahne {
  readonly id: string;
  readonly sure: number;
  readonly sahne: StatePatch;
}

// Her adımın sahnesi baştan kurulur; önceki adımda olup bu adımda olmayan varlıklar silinir.
function adimlar(sahneler: readonly Sahne[]): Step[] {
  let onceki: StatePatch = {};
  return sahneler.map((s) => {
    const sil = Object.fromEntries(Object.keys(onceki).filter((id) => !(id in s.sahne)).map((id) => [id, null]));
    onceki = s.sahne;
    return { id: s.id, duration: s.sure, patch: { ...sil, ...s.sahne } };
  });
}

function sicaklikAdimi(t: number): string {
  if (t < 1) return 'sicaklik-dusuk';
  return t === 1 ? 'sicaklik-bir' : 'sicaklik-yuksek';
}

function topkAdimi(k: number): string {
  if (k === 0) return 'topk-yok';
  return k === 1 ? 'topk-bir' : 'topk';
}

// Karşılaştırma adımı yalnızca sıcaklığa ve top-k'ya bağlıdır; dile ve üretilen cümleye bağlı değildir.
function tohumAdimi(t: number, k: number): string {
  if (k === 1) return 'tohumlar-greedy';
  if (t <= 0.3) return 'tohumlar-soguk';
  if (t >= 1.5) return k === 0 ? 'tohumlar-sicak' : 'tohumlar-sicak-k';
  return 'tohumlar';
}

function sahneler(h: Hesap): Sahne[] {
  const bas = ikiDil((d) => bant(h.diller[d], d, 0, false));
  const ilk = (dagilim: Dagilim, etiket: string) => ({ ...ikiDil((d) => ({ ...bant(h.diller[d], d, 0, false), ...cubuklar(h.diller[d], d, 0, dagilim, false) })), ...cubukAdi(etiket) });
  const topk = topkAdimi(h.topk);
  const tohumlar: Sahne = { id: tohumAdimi(h.sicaklik, h.topk), sure: 1300, sahne: { ...tohumSahnesi(h), ...baslik('tohumlarBaslik'), ...alt('tohumlar') } };
  const ozet = Object.fromEntries(Object.entries({ ...tohumlar.sahne, ...alt('ozet') }).filter(([id]) => id !== 'yazi-alt-iki'));
  return [
    { id: 'baslangic', sure: 1000, sahne: { ...bas, ...baslik('baslangicBaslik'), ...alt('baslangic', 'renkler') } },
    { id: 'olasilik', sure: 1200, sahne: { ...ilk('ham', 'cubukHam'), ...baslik('olasilikBaslik'), ...alt('olasilik') } },
    { id: sicaklikAdimi(h.sicaklik), sure: 1200, sahne: { ...ilk('sicak', 'cubukSicak'), ...baslik('sicaklikBaslik'), ...alt('sicaklik') } },
    {
      id: topk,
      sure: 1200,
      sahne: { ...ilk('p', topk === 'topk-yok' ? 'cubukTopkYok' : 'cubukTopk'), ...baslik(topk === 'topk-yok' ? 'topkYokBaslik' : 'topkBaslik'), ...alt(topk === 'topk-yok' ? 'topkYok' : 'topk') },
    },
    {
      id: 'sec',
      sure: 1300,
      sahne: { ...bantVeCubuk(h, 1, 0, 'p', true), ...cubukAdi('cubukTopk'), ...yaziYamasi('u', U.x, U.y, 'cekilen', { hiza: 'start', boy: 'kucuk' }), ...baslik('secBaslik'), ...alt('sec') },
    },
    {
      id: 'dongu',
      sure: 1300,
      sahne: { ...bantVeCubuk(h, 2, 1, 'p', true), ...cubukAdi('cubukIkinci'), ...yaziYamasi('u', U.x, U.y, 'cekilenIki', { hiza: 'start', boy: 'kucuk' }), ...baslik('donguBaslik'), ...alt('dongu') },
    },
    { id: 'cumle', sure: 1200, sahne: { ...ikiDil((d) => bant(h.diller[d], d, h.diller[d].uretilen.length, false)), ...baslik('cumleBaslik'), ...alt('cumle') } },
    tohumlar,
    { id: 'ozet', sure: 600, sahne: ozet },
  ];
}

const yuzde = (v: number) => 100 * v;

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const { tr, en } = h.diller;
  const deger = {
    baslangic: h.baslangic,
    sicaklik: h.sicaklik,
    topk: h.topk,
    tohum: h.tohum,
    tohumIki: h.tohum + 1,
    tohumUc: h.tohum + 2,
    adet: ADET,
    sozlukTr: SOZLUK.tr.length,
    sozlukEn: SOZLUK.en.length,
    parametreTr: PARAMETRE.tr,
    parametreEn: PARAMETRE.en,
  };
  const dilSayilari = (o: DilSonucu, s: 'Tr' | 'En') => ({
    [`basSayi${s}`]: o.bas.length,
    [`enYuksek${s}`]: yuzde(o.adimlar[0]!.enYuksek),
    [`bes${s}`]: yuzde(o.adimlar[0]!.bes),
    [`enYuksekSicak${s}`]: yuzde(o.adimlar[0]!.enYuksekSicak),
    [`besSicak${s}`]: yuzde(o.adimlar[0]!.besSicak),
    [`kesilen${s}`]: yuzde(o.adimlar[0]!.kesilen),
    [`kuyruk${s}`]: yuzde(1 - o.adimlar[0]!.besSicak),
    [`sira${s}`]: o.adimlar[0]!.sira,
    [`sec${s}`]: yuzde(o.adimlar[0]!.p[o.adimlar[0]!.secilen]!),
    [`siraIki${s}`]: o.adimlar[1]!.sira,
    [`secIki${s}`]: yuzde(o.adimlar[1]!.p[o.adimlar[1]!.secilen]!),
    [`uretilen${s}`]: o.uretilen.length,
    [`farkli${s}`]: o.farkli,
  });
  // Çekilen sayılar tohumdan gelir ve iki dilde aynıdır.
  const hesap = { ...dilSayilari(tr, 'Tr'), ...dilSayilari(en, 'En'), u: tr.adimlar[0]!.u, uIki: tr.adimlar[1]!.u };
  return { timeline: { initial: { deger, hesap }, steps: adimlar(sahneler(h)) } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'dil-modeli',
  sira: 11,
  sahne: { tur: 'bant' },
  onKosul: ['diziler/transformer', 'diziler/tokenizasyon'],
  ilgili: ['diziler/self-attention', 'diziler/rnn'],
  girdiler: [
    { id: 'baslangic', min: 0, max: BASLANGICLAR.length - 1, adim: 1, varsayilan: VARSAYILAN.baslangic },
    { id: 'sicaklik', min: 0.1, max: 3, adim: 0.1, varsayilan: VARSAYILAN.sicaklik },
    { id: 'topk', min: 0, max: 10, adim: 1, varsayilan: VARSAYILAN.topk },
    { id: 'tohum', min: 1, max: 100, adim: 1, varsayilan: VARSAYILAN.tohum },
  ],
  uret,
  defter: {
    // Türkçe model: üretilen sekiz token, ilk adımın en yüksek olasılığı, seçilen tokenın olasılığı ve sırası,
    // çekilen iki sayı, üç tohumdaki farklı cümle sayısı.
    hesapla: (g) => {
      const o = hesapla(g).diller.tr;
      const a = o.adimlar[0]!;
      return [...o.dizi.slice(o.bas.length), a.enYuksek, a.p[a.secilen]!, a.sira, a.u, o.adimlar[1]!.u, o.farkli];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'A = {k: np.array(v)',
        '     for k, v in AGIRLIK.items()}',
        'V, d = len(SOZLUK), 16',
        '',
        'def ln(x, o):',
        '    m = x.mean(-1, keepdims=True)',
        '    s = x.var(-1, keepdims=True)',
        '    x = (x - m) / np.sqrt(s + 1e-5)',
        '    return (x * A[o + "weight"]',
        '            + A[o + "bias"])',
        '',
        'def lin(x, o, m):',
        '    W = A[o + "weight"]',
        '    W = W.reshape(m, -1)',
        '    return x @ W.T + A[o + "bias"]',
        '',
        'def logit(ids):',
        '    n = len(ids)',
        '    p = np.arange(n)[:, None]',
        '    f = np.exp(np.arange(0, d, 2)',
        '               * -np.log(1e4) / d)',
        '    E = A["gomme.weight"]',
        '    x = E.reshape(V, d)[ids]',
        '    x[:, 0::2] += np.sin(p * f)',
        '    x[:, 1::2] += np.cos(p * f)',
        '    M = np.triu(np.ones((n, n)), 1)',
        '    for j in range(2):',
        '        o = "bloklar.%d." % j',
        '        s = o + "self_attn."',
        '        h = ln(x, o + "norm1.")',
        '        Q = lin(h, s + "in_proj_",',
        '                3 * d)',
        '        Q = Q.reshape(n, 3, 2, 8)',
        '        q, k, v = Q.transpose(',
        '            1, 2, 0, 3)',
        '        S = q @ k.swapaxes(1, 2)',
        '        S = S / np.sqrt(8)',
        '        S[:, M > 0] = -np.inf',
        '        e = np.exp(S - S.max(',
        '            2, keepdims=True))',
        '        a = e / e.sum(2)[..., None]',
        '        z = (a @ v).transpose(1, 0, 2)',
        '        z = z.reshape(n, d)',
        '        x = x + lin(z, s',
        '            + "out_proj.", d)',
        '        h = ln(x, o + "norm2.")',
        '        h = lin(h, o + "linear1.",',
        '                64)',
        '        h = np.maximum(h, 0)',
        '        x = x + lin(h, o',
        '            + "linear2.", d)',
        '    h = ln(x[-1], "son.")',
        '    return lin(h, "cikis.", V)',
        '',
        'M32 = 0xFFFFFFFF',
        'def mulberry32(s):',
        '    def sayi():',
        '        nonlocal s',
        '        s = (s + 0x6D2B79F5) & M32',
        '        t = (s ^ s >> 15) * (s | 1)',
        '        t &= M32',
        '        r = (t ^ t >> 7) * (t | 61)',
        '        t ^= (t + r) & M32',
        '        return (t ^ t >> 14) / 2**32',
        '    return sayi',
        '',
        'def ornekle(z, T, k, u):',
        '    z = z / T',
        '    p = np.exp(z - z.max())',
        '    p = p / p.sum()',
        '    if k > 0:',
        '        s = np.argsort(-p,',
        '            kind="stable")',
        '        p[s[k:]] = 0',
        '        p = p / p.sum()',
        '    c = np.cumsum(p)',
        '    return int((c <= u).sum())',
        '',
        'b = {baslangic:t}',
        'T, k = {sicaklik}, {topk:t}',
        'u = mulberry32({tohum:t})',
        'ids = [SOZLUK.index(w)',
        '       for w in BASLANGIC[b]]',
        'z = logit(ids)',
        'p = np.exp(z - z.max())',
        'print(np.sort(p / p.sum())[-5:])',
        'for _ in range(8):',
        '    z = logit(ids[-24:])',
        '    ids.append(ornekle(z, T, k,',
        '                       u()))',
        'print(" ".join(SOZLUK[i]',
        '               for i in ids))',
      ],
      isaret: {
        baslangic: [81, 84, 85],
        olasilik: [19, 54, 55, 86, 87, 88],
        'sicaklik-dusuk': [69, 70, 71, 72],
        'sicaklik-bir': [69, 70, 71, 72],
        'sicaklik-yuksek': [69, 70, 71, 72],
        'topk-yok': [73],
        'topk-bir': [73, 74, 75, 76, 77],
        topk: [73, 74, 75, 76, 77],
        sec: [78, 79, 83],
        dongu: [89, 90, 91, 92],
        cumle: [89, 93, 94],
        'tohumlar-greedy': [73, 74, 75, 76, 77],
        'tohumlar-soguk': [70, 71, 72],
        tohumlar: [83],
        'tohumlar-sicak': [70, 71, 73],
        'tohumlar-sicak-k': [73, 74, 75, 76, 77],
        ozet: [89, 90, 91, 92],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import math',
        'import torch',
        'import torch.nn as nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'V, d = len(SOZLUK), 16',
        'Blok = nn.TransformerEncoderLayer',
        '',
        'class Model(nn.Module):',
        '    def __init__(self):',
        '        super().__init__()',
        '        E = nn.Embedding(V, d)',
        '        self.gomme = E',
        '        self.bloklar = nn.ModuleList(',
        '            Blok(d, 2, 64, dropout=0,',
        '                 batch_first=True,',
        '                 norm_first=True)',
        '            for _ in range(2))',
        '        self.son = nn.LayerNorm(d)',
        '        self.cikis = nn.Linear(d, V)',
        '',
        '    def forward(self, x):',
        '        n = x.shape[1]',
        '        p = torch.arange(n)[:, None]',
        '        f = torch.exp(',
        '            torch.arange(0, d, 2)',
        '            * -math.log(1e4) / d)',
        '        P = torch.zeros(n, d)',
        '        P[:, 0::2] = torch.sin(p * f)',
        '        P[:, 1::2] = torch.cos(p * f)',
        '        h = self.gomme(x) + P',
        '        M = torch.full((n, n),',
        '            -math.inf).triu(1)',
        '        for b in self.bloklar:',
        '            h = b(h, src_mask=M,',
        '                  is_causal=True)',
        '        return self.cikis(self.son(h))',
        '',
        'm = Model()',
        'sd = m.state_dict()',
        'm.load_state_dict({',
        '    k: torch.tensor(AGIRLIK[k])',
        '    .view_as(sd[k]) for k in sd})',
        '',
        'T, k = {sicaklik}, {topk:t}',
        '# mulberry32: sıfırdan panelinde',
        'u = mulberry32({tohum:t})',
        'ids = [SOZLUK.index(w) for w',
        '       in BASLANGIC[{baslangic:t}]]',
        'with torch.no_grad():',
        '    for _ in range(8):',
        '        x = torch.tensor([ids[-24:]])',
        '        z = m(x)[0, -1] / T',
        '        p = torch.softmax(z, -1)',
        '        if k > 0:',
        '            e = p.topk(k).values[-1]',
        '            p = p * (p >= e)',
        '            p = p / p.sum()',
        '        c = p.cumsum(0)',
        '        i = int((c <= u()).sum())',
        '        ids.append(i)',
        'print(" ".join(SOZLUK[i]',
        '               for i in ids))',
        '',
        '# Gerçek bir model; ilk kullanımda',
        '# yarım gigabayt indirir.',
        'from transformers import (',
        '    AutoTokenizer,',
        '    AutoModelForCausalLM)',
        'ad = "openai-community/gpt2"',
        'tok = AutoTokenizer.from_pretrained(',
        '    ad)',
        'M = AutoModelForCausalLM',
        'gpt2 = M.from_pretrained(ad)',
        'x = tok("The small dog",',
        '        return_tensors="pt")',
        'torch.manual_seed({tohum:t})',
        'y = gpt2.generate(**x,',
        '    do_sample=True,',
        '    temperature={sicaklik},',
        '    top_k={topk:t},',
        '    max_new_tokens=8)',
        'print(tok.decode(y[0]))',
      ],
      isaret: {
        baslangic: [48, 49],
        olasilik: [37, 52, 53, 54],
        'sicaklik-dusuk': [53, 54],
        'sicaklik-bir': [53, 54],
        'sicaklik-yuksek': [53, 54],
        'topk-yok': [55],
        'topk-bir': [55, 56, 57, 58],
        topk: [55, 56, 57, 58],
        sec: [47, 59, 60],
        dongu: [51, 52, 61],
        cumle: [62, 63],
        'tohumlar-greedy': [55, 56, 57, 58],
        'tohumlar-soguk': [53, 54],
        tohumlar: [47],
        'tohumlar-sicak': [53, 54, 55],
        'tohumlar-sicak-k': [55, 56, 57, 58],
        ozet: [78, 79, 80, 81, 82, 83],
      },
    },
  },
});
