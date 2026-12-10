import type { StatePatch, Step, Value } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { BITIS, DILLER, kimlikler, ORNEKLER, SOZLUK, type Dil } from '@/lib/dizi.ts';
import { cevir, type Agirlik, type CozucuAdimi } from '@/lib/yinelemeli.ts';
import { adGenisligi, SAHNE } from '@/components/sahneler/TezgahSahnesi.tsx';
import AGIRLIK from '@/lib/dizi-ceviri-dikkatli.json';
import CEVIRI from '@/lib/dizi-ceviri.json';

// Dikkat mekanizması: aynı çeviri bu kez Bahdanau'nun toplamalı dikkatiyle. Kodlayıcının bütün gizli durumları
// saklanır; çözücü her adımda her birine bir skor verir, e_j = v · tanh(W s + U h_j + b), softmax bu skorları
// ağırlıklara çevirir ve bağlam vektörü c = Σ a_j h_j her adımda yeniden hesaplanır. Hesabın tamamı
// src/lib/yinelemeli.ts'teki cevir'dir; dikkat ağırlıkları her çözücü adımında oradan gelir.
// Isı haritasının satırları İngilizce çıktı, sütunları Türkçe girdi. Sütun adları dik yazılır; İngilizce sayfada
// Türkçe kelimenin yanında karşılığı da yazdığı için üstte 100 ile 150 piksel yer kaplar. Satır en az 18 piksel
// olunca iki dilde de sığan örnek cümleler 4, 5 ve 6 tokenlık beş cümledir; 9 tokenlık cümlenin 12 satırı sığmaz.
// Varsayılan küçük kuş büyük inekleri izler cümlesi ve 4. adım: İngilizce fiil watches satırında ağırlığın yüzde
// 92'si Türkçe cümlenin sonundaki izler'dedir, sonraki satırlar cümlenin ortasındaki büyük ve inekleri'ne döner.

// Yamalar burada parça parça kurulur; çizelge onları salt okunur StatePatch olarak alır.
type Yama = Record<string, Record<string, Value> | null>;

const A: Agirlik = AGIRLIK;
const H = CEVIRI.gizli;
const NOKTA = SOZLUK.en.indexOf(BITIS);
const EN = SOZLUK.en;

// İngilizce sayfada sütun adında Türkçe kelimenin yanında yazan kısa karşılık. Kelimeler scripts/dizi_derlem.py'den.
export const KARSILIK: Readonly<Record<string, string>> = {
  ve: 'and', yaşlı: 'old', çocuk: 'child', öğretmen: 'teacher', küçük: 'small', büyük: 'big', su: 'water', çocuklar: 'children',
  dün: 'yesterday', gün: 'day', her: 'every', öğretmenler: 'teachers', şimdi: 'now', kuş: 'bird', köpek: 'dog', sıcak: 'warm',
  kedi: 'cat', inek: 'cow', suyu: 'water', mektup: 'letter', top: 'ball', ekmek: 'bread', yiyor: 'eating', içer: 'drinks',
  izler: 'watches', içiyor: 'drinking', taze: 'fresh', izliyor: 'watching', izledi: 'watched', yer: 'eats', yedi: 'ate',
  içti: 'drank', mektubu: 'letter', topu: 'ball', et: 'meat', inekler: 'cows', kuşlar: 'birds', köpekler: 'dogs',
  kediler: 'cats', uzun: 'long', ekmeği: 'bread', süt: 'milk', elma: 'apple', izlediler: 'watched', eti: 'meat',
  içtiler: 'drank', yediler: 'ate', içerler: 'drink', izliyorlar: 'watching', içiyorlar: 'drinking', yiyorlar: 'eating',
  yerler: 'eat', izlerler: 'watch', kitap: 'book', köpeği: 'dog', sütü: 'milk', çocuğu: 'child', ineği: 'cow', kediyi: 'cat',
  öğretmeni: 'teacher', kuşu: 'bird', elmayı: 'apple', kırmızı: 'red', atar: 'throws', yazar: 'writes', yazdı: 'wrote',
  atıyor: 'throwing', okudu: 'read', okur: 'reads', attı: 'threw', yazıyor: 'writing', okuyor: 'reading', kitabı: 'book',
  ot: 'grass', çocukları: 'children', öğretmenleri: 'teachers', köpekleri: 'dogs', kedileri: 'cats', okuyorlar: 'reading',
  okurlar: 'read', inekleri: 'cows', attılar: 'threw', kuşları: 'birds', okudular: 'read', yazdılar: 'wrote', atarlar: 'throw',
  yazarlar: 'write', yazıyorlar: 'writing', atıyorlar: 'throwing', otu: 'grass',
};

// Fiil biçimleri, derlemin fiil tablosundan: Türkçe çekimler ve İngilizce biçimler. is ve are yardımcı fiildir,
// sayılmaz.
const TR_FIIL = new Set(
  'içer içerler içti içtiler içiyor içiyorlar yer yerler yedi yediler yiyor yiyorlar izler izlerler izledi izlediler izliyor izliyorlar okur okurlar okudu okudular okuyor okuyorlar yazar yazarlar yazdı yazdılar yazıyor yazıyorlar atar atarlar attı attılar atıyor atıyorlar'.split(' '),
);
const EN_FIIL = new Set('drinks drink drank drinking eats eat ate eating watches watch watched watching reads read reading writes write wrote writing throws throw threw throwing'.split(' '));
const ZAMAN = new Set(['dün', 'şimdi', 'her']);

// Deneme kümesinde ölçüldü: scripts/dizi_derlem.py'nin derlem(2000, 4) cümleleri, bu ağırlıklar ve açgözlü çeviri.
// Dikkatli model 2000 cümlenin hepsini doğru çevirir. Bu çevirilerdeki 2768 İngilizce fiil satırının 1537'sinde en büyük ağırlık Türkçe
// fiilde, 1208'inde fiilin hemen sağındaki tokendadır: ve ya da nokta. Kalan 23 satırda başka bir yerdedir.
// Kodlayıcı tek yönlü olduğu için fiilin hemen sağındaki durum da fiili bilir.
export const FIIL_OLCUM = { adet: 2768, fiilde: 1537, sagda: 1208 } as const;

// Tezgahın ölçüleri. Hücre yazısı küçük, 12 piksel; 100 sayısı üç karakter, 3 × 12 × 0,68 artı iki yanda 3 piksel
// 31 piksel ister. Satır en az 18 piksel ki küçük yazı okunsun; en çok 26.
const HUCRE_G = 32;
const SATIR_EN_AZ = 18;
const SATIR_EN_COK = 26;
const PAY = 4;
// TezgahSahnesi'ndeki matrisKutusu ile aynı: satır adlarının sağında 14, sağda 8, sütun adlarının üstünde 8, altta
// matrisin adı için 26 piksel.
const AD_SAG = 14;
const SAG = 8;
const UST_PAY = 8;
const ALT = 26;

const sutunAdi = (k: string, dil: Dil) => (dil === 'tr' || k === BITIS ? k : `${k} · ${KARSILIK[k] ?? ''}`);

interface Duzen {
  readonly sol: number;
  readonly ust: Readonly<Record<Dil, number>>;
  readonly yukseklik: number;
}

function duzenle(tr: readonly string[], en: readonly string[]): Duzen | null {
  const sol = Math.max(...en.map(adGenisligi)) + AD_SAG;
  const ust = Object.fromEntries(DILLER.map((d) => [d, Math.max(...tr.map((k) => adGenisligi(sutunAdi(k, d)))) + UST_PAY])) as Record<Dil, number>;
  const yukseklik = Math.min(SATIR_EN_COK, Math.floor((SAHNE.yukseklik - 2 * PAY - Math.max(ust.tr, ust.en) - ALT) / en.length));
  const sigar = yukseklik >= SATIR_EN_AZ && 2 * PAY + sol + tr.length * HUCRE_G + SAG <= SAHNE.genislik - 240;
  return sigar ? { sol, ust, yukseklik } : null;
}

interface Cumle {
  readonly ornek: number;
  readonly tr: readonly string[];
  readonly adimlar: readonly CozucuAdimi[];
  readonly cikti: readonly string[];
  readonly duzen: Duzen;
}

// İki dilde de sahneye sığan örnek cümleler, Türkçe uzunluğa göre sıralı. Satır sayısı çevirinin uzunluğudur;
// dikkatli model örnek cümlelerin hepsini doğru çevirir.
export const CUMLELER: readonly Cumle[] = ORNEKLER.flatMap((o, ornek) => {
  const adimlar = cevir(A, true, kimlikler('tr', o.tr), NOKTA, H);
  const cikti = adimlar.map((a) => EN[a.cikti]!);
  const duzen = duzenle(o.tr, cikti);
  return duzen ? [{ ornek, tr: o.tr, adimlar, cikti, duzen }] : [];
}).sort((a, b) => a.tr.length - b.tr.length || a.ornek - b.ornek);

export const EN_COK_SATIR = Math.max(...CUMLELER.map((c) => c.cikti.length));
const VARSAYILAN = { cumle: Math.max(0, CUMLELER.findIndex((c) => c.ornek === 6)), adim: 4 } as const;

// Uzunluğa göre tam doğru çeviri oranı, iki model; deneme kümesinin 2000 cümlesi.
const oran = (m: 'dikkatsiz' | 'dikkatli') =>
  Object.entries(CEVIRI[m].dogruluk)
    .map(([n, [dogru = 0, adet = 1]]) => ({ n: Number(n), oran: dogru / adet }))
    .sort((a, b) => a.n - b.n);
export const DOGRULUK = { dikkatsiz: oran('dikkatsiz'), dikkatli: oran('dikkatli') };

const enBuyuk = (a: readonly number[]) => a.reduce((e, x, i) => (x > a[e]! ? i : e), 0);

export function hesapla(g: Readonly<Record<string, number>>) {
  const cumle = Math.min(CUMLELER.length - 1, Math.max(0, Math.round(g['cumle'] ?? VARSAYILAN.cumle)));
  const c = CUMLELER[cumle]!;
  const adim = Math.min(c.adimlar.length, Math.max(1, Math.round(g['adim'] ?? VARSAYILAN.adim)));
  const dikkat = c.adimlar.map((a) => a.dikkat!);
  const satir = dikkat[adim - 1]!;
  // Fiil satırları: k. İngilizce fiil k. Türkçe fiile karşılık gelir. Ağırlığın fiile ve hemen sağındaki tokena
  // düşen kısmı.
  const trFiil = c.tr.flatMap((k, j) => (TR_FIIL.has(k) ? [j] : []));
  const fiiller = c.cikti.flatMap((k, i) => (EN_FIIL.has(k) ? [i] : [])).map((i, n) => ({ i, j: trFiil[Math.min(n, trFiil.length - 1)]! }));
  const ilkFiil = fiiller[0]!;
  const fiilAgirlik = dikkat[ilkFiil.i]![ilkFiil.j]! + (dikkat[ilkFiil.i]![ilkFiil.j + 1] ?? 0);
  return { cumle, c, adim, dikkat, satir, hedef: enBuyuk(satir), fiiller, fiilAgirlik, zaman: c.tr.some((k) => ZAMAN.has(k)) };
}

type Hesap = ReturnType<typeof hesapla>;

// Isı haritası: her dilde ayrı varlık, çünkü sütun adları ve yeri dile göre değişir. Görünen satırlar g ile açılır.
function isiYeri(h: Hesap, dil: Dil) {
  const d = h.c.duzen;
  const boy = d.ust[dil] + h.c.cikti.length * d.yukseklik + ALT;
  return { x: PAY + d.sol, y: Math.round((SAHNE.yukseklik - boy) / 2 + d.ust[dil]) };
}

function isi(h: Hesap, gorunen: number): StatePatch {
  const yama: Yama = {};
  for (const dil of DILLER) {
    const { x, y } = isiYeri(h, dil);
    const e: Record<string, Value> = {
      dil,
      ad: 'dikkat',
      satir: h.c.cikti.length,
      sutun: h.c.tr.length,
      x,
      y,
      hucreGenislik: HUCRE_G,
      hucreYukseklik: h.c.duzen.yukseklik,
      isi: 1,
      isiEnCok: 100,
      kucuk: 1,
      basamak: 0,
      satirAd: h.c.cikti.join('|'),
      sutunAd: h.c.tr.map((k) => sutunAdi(k, dil)).join('|'),
    };
    h.dikkat.forEach((r, i) =>
      r.forEach((v, j) => {
        e[`v${i}_${j}`] = 100 * v;
        e[`g${i}_${j}`] = i < gorunen ? 1 : 0;
      }),
    );
    yama[`matris-isi-${dil}`] = e;
  }
  return yama;
}

// İfade sahnenin sağında, ısı haritasının yanında; iki dilde aynı yazı.
function ifade(h: Hesap, metin: string | null): StatePatch {
  if (!metin) return { toplam: null };
  const x = PAY + h.c.duzen.sol + h.c.tr.length * HUCRE_G + SAG + 18;
  return { toplam: { metin, x, y: 168 } };
}

const vurgu = (ad: string, ozellik: Record<string, Value>): StatePatch => ({ [`vurgu-${ad}`]: { matris: 'dikkat', ...ozellik } });
const VURGULAR = ['satir', 'hucre', 'fiil', 'fiil2', 'fiilsag'];
const vurgulariSil = (): StatePatch => Object.fromEntries(VURGULAR.map((v) => [`vurgu-${v}`, null]));

// Doğruluk tablosu: iki model, sütunlar Türkçe cümlenin token sayısı, değerler yüzde.
function tablo(): StatePatch {
  const yama: Yama = {};
  const n = DOGRULUK.dikkatsiz.length;
  const hg = 36;
  const hy = 30;
  for (const dil of DILLER) {
    const adlar = dil === 'tr' ? ['dikkatsiz', 'dikkatli'] : ['no attention', 'attention'];
    const sol = Math.max(...adlar.map(adGenisligi)) + AD_SAG;
    const ust = adGenisligi('13') + UST_PAY;
    const w = sol + n * hg + SAG;
    const boy = ust + 2 * hy + ALT;
    const e: Record<string, Value> = {
      dil,
      ad: 'tablo',
      satir: 2,
      sutun: n,
      x: Math.round((SAHNE.genislik - w) / 2 + sol),
      y: Math.round((SAHNE.yukseklik - boy) / 2 + ust),
      hucreGenislik: hg,
      hucreYukseklik: hy,
      isi: 1,
      isiEnCok: 100,
      kucuk: 1,
      basamak: 0,
      satirAd: adlar.join('|'),
      sutunAd: DOGRULUK.dikkatsiz.map((d) => String(d.n)).join('|'),
    };
    (['dikkatsiz', 'dikkatli'] as const).forEach((m, i) => DOGRULUK[m].forEach((d, j) => (e[`v${i}_${j}`] = 100 * d.oran)));
    yama[`matris-tablo-${dil}`] = e;
  }
  return yama;
}

function adimlar(h: Hesap): Step[] {
  const n = h.c.cikti.length;
  const f = h.fiiller[0]!;
  const ok = (i: number) => `${h.c.cikti[i]} ← ${h.c.tr[enBuyuk(h.dikkat[i]!)]}`;
  return [
    { id: 'cumle', duration: 900, patch: { ...isi(h, 0) } },
    {
      id: 'skor',
      duration: 1200,
      patch: { ...isi(h, 1), ...vurgu('satir', { tip: 'satir', i: 0 }), ...ifade(h, 'a = softmax(e)') },
    },
    { id: 'baglam', duration: 1100, patch: { ...ifade(h, 'c = Σ a·h') } },
    {
      id: 'adim',
      duration: 1200,
      patch: { ...isi(h, h.adim), ...vurgu('satir', { tip: 'satir', i: h.adim - 1 }), ...vurgu('hucre', { tip: 'hucre', i: h.adim - 1, j: h.hedef }), ...ifade(h, ok(h.adim - 1)) },
    },
    { id: h.zaman ? 'tum-zaman' : 'tum', duration: 1200, patch: { ...isi(h, n), ...vurgulariSil(), ...ifade(h, null) } },
    {
      id: 'fiil',
      duration: 1200,
      patch: {
        ...vurgu('fiil', { tip: 'satir', i: f.i }),
        ...vurgu('fiil2', { tip: 'hucre', i: f.i, j: f.j }),
        ...(f.j + 1 < h.c.tr.length ? vurgu('fiilsag', { tip: 'hucre', i: f.i, j: f.j + 1 }) : {}),
        ...ifade(h, `${h.c.cikti[f.i]} ← ${h.c.tr[f.j]}`),
      },
    },
    { id: 'dogruluk', duration: 1200, patch: { 'matris-isi-tr': null, 'matris-isi-en': null, ...vurgulariSil(), ...ifade(h, null), ...tablo() } },
    { id: 'ozet', duration: 500, patch: { 'matris-tablo-tr': null, 'matris-tablo-en': null, ...isi(h, n) } },
  ];
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const yuzde = (m: 'dikkatsiz' | 'dikkatli', n: number) => Math.round(100 * (DOGRULUK[m].find((d) => d.n === n)?.oran ?? 0));
  const deger = {
    cumle: h.cumle,
    adim: h.adim,
    gizli: H,
    trUzunluk: h.c.tr.length,
    enUzunluk: h.c.cikti.length,
    parametre: Object.values(A).reduce((t, v) => t + v.length, 0),
    fiilAdet: FIIL_OLCUM.adet,
    fiilYuzde: Math.round((100 * (FIIL_OLCUM.fiilde + FIIL_OLCUM.sagda)) / FIIL_OLCUM.adet),
    fiildeYuzde: Math.round((100 * FIIL_OLCUM.fiilde) / FIIL_OLCUM.adet),
    sagdaYuzde: Math.round((100 * FIIL_OLCUM.sagda) / FIIL_OLCUM.adet),
  };
  const hesap = {
    adimEnCok: 100 * h.satir[h.hedef]!,
    adimSutun: h.hedef + 1,
    ilkEnCok: 100 * Math.max(...h.dikkat[0]!),
    fiilAgirlik: 100 * h.fiilAgirlik,
    fiilSatir: h.fiiller[0]!.i + 1,
    d6Siz: yuzde('dikkatsiz', 6),
    d9Siz: yuzde('dikkatsiz', 9),
    d13Siz: yuzde('dikkatsiz', 13),
    d9Li: yuzde('dikkatli', 9),
    d13Li: yuzde('dikkatli', 13),
  };
  return { timeline: { initial: { deger, hesap }, steps: adimlar(h) } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'dikkat',
  sira: 8,
  sahne: { tur: 'tezgah' },
  onKosul: ['diziler/kodlayici-cozucu', 'sinir-agi/softmax'],
  ilgili: ['diziler/self-attention', 'diziler/transformer'],
  girdiler: [
    { id: 'cumle', min: 0, max: CUMLELER.length - 1, adim: 1, varsayilan: VARSAYILAN.cumle },
    { id: 'adim', min: 1, max: EN_COK_SATIR, adim: 1, varsayilan: VARSAYILAN.adim },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [...h.satir, h.c.adimlar[h.adim - 1]!.cikti];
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
        'H = 32',
        'def M(k, n):',
        '    return A[k].reshape(-1, n)',
        'def sg(x): return 1 / (1 + np.exp(-x))',
        '',
        'def gru(x, h, o, e):',
        '    W = M(o + "weight_ih" + e, len(x))',
        '    U = M(o + "weight_hh" + e, H)',
        '    a = W @ x + A[o + "bias_ih" + e]',
        '    b = U @ h + A[o + "bias_hh" + e]',
        '    r = sg(a[:H] + b[:H])',
        '    z = sg(a[H:2*H] + b[H:2*H])',
        '    n = np.tanh(a[2*H:] + r * b[2*H:])',
        '    return (1 - z) * n + z * h',
        '',
        'E = M("kod.gomme.weight", 16)',
        'h, K = np.zeros(H), []',
        'for w in CUMLELER[{cumle:t}]:',
        '    h = gru(E[TR.index(w)], h,',
        '            "kod.gru.", "_l0")',
        '    K.append(h)',
        'K = np.array(K)',
        '',
        'W = M("coz.W.weight", H)',
        'U = M("coz.U.weight", H)',
        'v = A["coz.v.weight"]',
        'D = M("coz.gomme.weight", 16)',
        'O = M("coz.cikis.weight", 2 * H)',
        'b = A["coz.cikis.bias"]',
        's, y, satirlar = h, EN.index("."), []',
        'for t in range(30):',
        '    e = np.tanh(W @ s + K @ U.T',
        '                + A["coz.U.bias"]) @ v',
        '    a = np.exp(e - e.max())',
        '    a /= a.sum()',
        '    c = a @ K',
        '    x = np.concatenate([D[y], c])',
        '    s = gru(x, s, "coz.gru.", "")',
        '    z = O @ np.concatenate([s, c]) + b',
        '    y = int(np.argmax(z))',
        '    satirlar.append(a)',
        '    if EN[y] == ".":',
        '        break',
        'P = 100 * np.array(satirlar)',
        'print(P.round())',
      ],
      isaret: {
        cumle: [20, 21, 22, 23, 24, 25, 26],
        skor: [36, 37, 38, 39],
        baglam: [40],
        adim: [41, 42, 43, 44, 45],
        tum: [48, 49],
        'tum-zaman': [48, 49],
        fiil: [48, 49],
        dogruluk: [44],
        ozet: [40, 41, 42],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'm = nn.Module()',
        'm.kod = nn.Module()',
        'm.kod.gomme = nn.Embedding(91, 16)',
        'm.kod.gru = nn.GRU(16, 32,',
        '                   batch_first=True)',
        'c = m.coz = nn.Module()',
        'c.gomme = nn.Embedding(62, 16)',
        'c.W = nn.Linear(32, 32, bias=False)',
        'c.U = nn.Linear(32, 32)',
        'c.v = nn.Linear(32, 1, bias=False)',
        'c.gru = nn.GRUCell(16 + 32, 32)',
        'c.cikis = nn.Linear(64, 62)',
        'sd = m.state_dict()',
        'm.load_state_dict({k: torch.tensor(',
        '    AGIRLIK[k]).view_as(sd[k])',
        '    for k in sd})',
        '',
        'ids = [TR.index(w) for w in',
        '       CUMLELER[{cumle:t}]]',
        'x = torch.tensor([ids])',
        'with torch.no_grad():',
        '    K, h = m.kod.gru(m.kod.gomme(x))',
        '    s = h[0]',
        '    y = torch.tensor([EN.index(".")])',
        '    for t in range(30):',
        '        e = c.v(torch.tanh(',
        '            c.W(s)[:, None] + c.U(K)))',
        '        a = e.squeeze(-1).softmax(-1)',
        '        b = (a[..., None] * K).sum(1)',
        '        s = c.gru(torch.cat(',
        '            [c.gomme(y), b], -1), s)',
        '        o = c.cikis(torch.cat(',
        '            [s, b], -1))',
        '        y = o.argmax(-1)',
        '        k = EN[int(y)]',
        '        print(k, (100 * a).round())',
        '        if k == ".":',
        '            break',
      ],
      isaret: {
        cumle: [22, 23, 24, 25, 26],
        skor: [30, 31, 32],
        baglam: [33],
        adim: [34, 35, 36, 37, 38],
        tum: [40],
        'tum-zaman': [40],
        fiil: [40],
        dogruluk: [38],
        ozet: [12, 13, 14],
      },
    },
  },
});
