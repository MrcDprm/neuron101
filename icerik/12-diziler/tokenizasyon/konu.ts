import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { bpeEgit, bpeKodla, BPE_METNI, DILLER, kimlikler, SOZLUK, tokenBaytlari, tokenYazisi, utf8, type Birlesme, type Dil } from '@/lib/dizi.ts';
import { BANT, kartYamasi, kartYerleri, yaziYamasi, type KartOgesi, type KartYeri } from '@/lib/bant-sahnesi.ts';
import type { KartTuru } from '@/components/sahneler/BantSahnesi.tsx';

// Tokenizasyon: aynı cümle kelimelere, karakterlere, UTF-8 baytlarına ve bayt düzeyinde BPE parçalarına bölünür.
// Karar kaydı 008, bölüm 3 ve 4. BPE her girdi değişiminde iki dilin 200 cümlelik metniyle tarayıcıda eğitilir.
// Varsayılan: ilk cümle, BPE ve 100 birleştirme. Bu sayıda kedi tek token olmuştur ama kediler henüz olmamıştır;
// cümlede kedi ve ler iki ayrı kart olarak görünür. Türkçe harf ü iki bayttır ve bayt adımında onaltılık yazar.
const VARSAYILAN = { cumle: 0, yontem: 3, birlesme: 100 } as const;
export const YONTEM = { kelime: 0, karakter: 1, bayt: 2, bpe: 3 } as const;
// Birleştirme sayısının üst sınırı. uret her girdi değişiminde iki dilin BPE'sini baştan eğitir; 150 birleştirmede
// uret bu bilgisayarda ortalama 50, en çok 65 milisaniye sürdü, 200'de en çok 87. 150'de Türkçede kediler tek token
// olmuştur. İngilizce metin küçük olduğu için İngilizce eğitim 143 birleştirmede biter: her kelime tek tokendır.
export const EN_COK = 150;

// Cümle çiftleri derlemin kendisinden. Bayt kartları satırda 14 tane sığar; iki dilin karşılaştırmasında iki cümle
// alt alta iki satırdan uzun olmasın diye her cümle en çok 28 bayttır.
export const CUMLELER: readonly Readonly<Record<Dil, readonly string[]>>[] = [
  { tr: ['dün', 'kediler', 'et', 'yediler', '.'], en: ['the', 'cats', 'ate', 'meat', 'yesterday', '.'] },
  { tr: ['köpekler', 'su', 'içiyorlar', '.'], en: ['the', 'dogs', 'are', 'drinking', 'water', '.'] },
  { tr: ['büyük', 'kedi', 'suyu', 'içti', '.'], en: ['the', 'big', 'cat', 'drank', 'the', 'water', '.'] },
  { tr: ['inekler', 'köpeği', 'izlerler', '.'], en: ['the', 'cows', 'watch', 'the', 'dog', '.'] },
  { tr: ['kuşlar', 'ekmeği', 'yediler', '.'], en: ['the', 'birds', 'ate', 'the', 'bread', '.'] },
];
// Bir kökün biçimleri. Türkçede ekler aynı kökten çok biçim türetir, İngilizcede bu kök için iki biçim vardır.
// Cümlenin ortasındaki gibi önlerinde boşlukla kodlanırlar.
export const BICIMLER: Readonly<Record<Dil, readonly string[]>> = { tr: ['kedi', 'kediler', 'kediyi', 'kedileri'], en: ['cat', 'cats'] };
export const KOK: Readonly<Record<Dil, string>> = { tr: 'kedi', en: 'cat' };

export const cumleMetni = (kelimeler: readonly string[]) => kelimeler.join(' ').replace(/ \.$/, '.');

// Bir tokenın kart yazısı: kelimenin önündeki boşluk orta nokta olur; yarım kalan UTF-8 baytları tokenYazisi
// onaltılık yazar.
const BOSLUK = 0x20;
const COZUCU = new TextDecoder('utf-8', { fatal: true });
function gecerli(b: readonly number[]): boolean {
  try {
    COZUCU.decode(new Uint8Array(b));
    return true;
  } catch {
    return false;
  }
}
export function kartYazisi(baytlar: readonly number[]): string {
  if (baytlar[0] === BOSLUK) return '·' + (baytlar.length > 1 ? tokenYazisi(baytlar.slice(1)) : '');
  return tokenYazisi(baytlar);
}

export interface Token {
  readonly metin: string;
  readonly id: number;
  readonly tur: KartTuru;
}

function bpeTokenlari(metin: string, B: readonly Birlesme[]): Token[] {
  return bpeKodla(metin, B)
    .flat()
    .map((id) => {
      const b = tokenBaytlari(id, B);
      return { metin: kartYazisi(b), id, tur: !gecerli(b) ? 'hedef' : id >= 256 ? 'yeni' : 'kagit' };
    });
}

// Baytlar: Türkçe harfin iki baytı sarı, onaltılık yazılır.
const baytTokenlari = (metin: string): Token[] => bpeTokenlari(metin, []);
const karakterTokenlari = (metin: string): Token[] => [...metin].map((c) => ({ metin: c === ' ' ? '·' : c, id: c.codePointAt(0)!, tur: utf8(c).length > 1 ? 'hedef' : 'kagit' }));
const kelimeTokenlari = (dil: Dil, kelimeler: readonly string[]): Token[] => kimlikler(dil, kelimeler).map((id, i) => ({ metin: kelimeler[i]!, id, tur: 'kagit' }));

// Kökün biçimlerinin BPE parçaları. Bütün biçim tek tokensa mavi. Biçim bölünmüşse ilk parça kökün kendisiyse pembe,
// kökten uzun bir biçimse, örneğin kedileri'nde kediler, mavi; arkasındaki parçalar sarı. Kök bile bölünmüşse hepsi gri.
function bicimTokenlari(dil: Dil, B: readonly Birlesme[]): Token[][] {
  const bicim = new Set(BICIMLER[dil].map((k) => '·' + k));
  return BICIMLER[dil].map((k) => {
    const t = bpeTokenlari(' ' + k, B);
    const bas: KartTuru = t[0]!.metin === '·' + KOK[dil] ? 'girdi' : bicim.has(t[0]!.metin) ? 'yeni' : 'kagit';
    return t.map((x, i) => ({ ...x, tur: t.length === 1 ? 'yeni' : i === 0 ? bas : bas === 'kagit' ? 'kagit' : 'hedef' }));
  });
}

// bpeEgit belirlenimcidir ve yalnızca birleştirme sayısına bağlıdır: cümle ya da yöntem değişince yeniden eğitilmez.
const BPE_ONBELLEK = new Map<string, readonly Birlesme[]>();
function bpe(dil: Dil, birlesme: number): readonly Birlesme[] {
  const anahtar = `${dil}-${birlesme}`;
  let B = BPE_ONBELLEK.get(anahtar);
  if (!B) {
    B = bpeEgit(BPE_METNI[dil], birlesme);
    BPE_ONBELLEK.set(anahtar, B);
  }
  return B;
}

const sinirla = (v: number | undefined, a: number, b: number, d: number) => Math.min(b, Math.max(a, Math.round(v ?? d)));

export function hesapla(g: Readonly<Record<string, number>>) {
  const cumle = sinirla(g['cumle'], 0, CUMLELER.length - 1, VARSAYILAN.cumle);
  const yontem = sinirla(g['yontem'], 0, 3, VARSAYILAN.yontem);
  const birlesme = Math.round(sinirla(g['birlesme'], 10, EN_COK, VARSAYILAN.birlesme) / 10) * 10;
  // Her dilin tokenizer'ı kendi metniyle eğitilir.
  const B = { tr: bpe('tr', birlesme), en: bpe('en', birlesme) };
  // İlk birleştirme: en az 10 birleştirme öğrenildiği için listenin başı.
  const ilk = { tr: B.tr[0]!, en: B.en[0]! };
  const dil = (d: Dil) => {
    const kelimeler = CUMLELER[cumle]![d];
    const metin = cumleMetni(kelimeler);
    const karakter = karakterTokenlari(metin);
    const bicim = bicimTokenlari(d, B[d]);
    return {
      kelimeler,
      metin,
      kelime: kelimeTokenlari(d, kelimeler),
      karakter,
      bayt: baytTokenlari(metin),
      ilk: bpeTokenlari(metin, [ilk[d]]),
      bpe: bpeTokenlari(metin, B[d]),
      bicimKelime: kimlikler(d, BICIMLER[d]).map((id, i): Token => ({ metin: BICIMLER[d][i]!, id, tur: 'kagit' })),
      bicim,
      ikiBayt: karakter.filter((t) => t.tur === 'hedef').length,
      parcali: bicim.filter((t) => t.length > 1).length,
      harf: new Set(BPE_METNI[d]).size,
    };
  };
  const tr = dil('tr');
  const en = dil('en');
  // Türkçe cümle İngilizce metinle eğitilen tokenizer'la: gerçek tokenizer'ların durumu, küçük ölçekte.
  const ingilizceBpe = bpeTokenlari(tr.metin, B.en);
  const yontemTokenlari = (x: typeof tr) => [x.kelime, x.karakter, x.bayt, x.bpe][yontem]!;
  return { cumle, yontem, birlesme, B, ilk, tr, en, ingilizceBpe, turkce: yontemTokenlari(tr), ingilizce: yontemTokenlari(en) };
}

type Hesap = ReturnType<typeof hesapla>;

// --- Sahne ---

const BASLIK_Y = 34;
const KART_Y = 50;
const ALT = { bir: 300, iki: 324 } as const;
// Karşılaştırmada kartlar numarasız ve sık satırlı dizilir: iki cümle alt alta sığsın.
const SIK = 38;
// Kökün biçimleri numarasız, her biçim bir satırda.
const BICIM = { y: 56, satir: 40 } as const;

const ogeler = (t: readonly Token[], numarali = true): KartOgesi[] => t.map((x) => ({ metin: x.metin, alt: numarali ? String(x.id) : '', tur: x.tur }));

// Dile bağlı kart dizisi: kartlar soldan sağa, satır dolunca alt satıra.
function dizi(ad: string, dil: Dil, t: readonly Token[], y: number, numarali = true, satir: number = BANT.satir): StatePatch {
  const o = ogeler(t, numarali);
  return kartYamasi(ad, dil, o, kartYerleri(o, BANT.sol, y, BANT.sag, satir));
}

// İki dilin sayfasında da görünen kart dizisi; karşılaştırma adımlarında iki cümle birlikte durur.
function ortakDizi(ad: string, t: readonly Token[], y: number): { yama: StatePatch; yerler: KartYeri[] } {
  const o = ogeler(t, false);
  const yerler = kartYerleri(o, BANT.sol, y, BANT.sag, SIK);
  const yama: StatePatch = Object.fromEntries(o.map((k, i) => [`token-${ad}-${i}`, { metin: k.metin, alt: '', tur: k.tur ?? 'kagit', x: yerler[i]!.x, y: yerler[i]!.y, w: yerler[i]!.w, opacity: 1 }]));
  return { yama, yerler };
}

const baslik = (etiket: string) => yaziYamasi('baslik', BANT.sol, BASLIK_Y, etiket, { hiza: 'start', boy: 'kucuk' });
const alt = (bir: string, iki?: string): StatePatch => ({
  ...yaziYamasi('alt-bir', BANT.sol, ALT.bir, bir, { hiza: 'start', boy: 'kucuk' }),
  ...(iki ? yaziYamasi('alt-iki', BANT.sol, ALT.iki, iki, { hiza: 'start', boy: 'kucuk' }) : {}),
});

// Her dilde aynı adla bir kart dizisi.
const ikiDil = (f: (d: Dil) => StatePatch): StatePatch => Object.assign({}, ...DILLER.map(f));

function cumleSahnesi(h: Hesap, tur: 'kelime' | 'karakter' | 'bayt' | 'ilk' | 'bpe'): StatePatch {
  return ikiDil((d) => dizi('cumle', d, h[d][tur], KART_Y));
}

// Bir kökün biçimleri kelime düzeyinde: her biri sözlükte ayrı bir numara.
function kelimeBicimSahnesi(h: Hesap): StatePatch {
  return {
    ...ikiDil((d) => dizi('cumle', d, h[d].kelime.map((t) => ({ ...t, tur: 'soluk' })), KART_Y)),
    ...yaziYamasi('bicimAd', BANT.sol, 146, 'bicimler', { hiza: 'start', boy: 'kucuk' }),
    ...ikiDil((d) => dizi('bicim', d, h[d].bicimKelime, 156)),
  };
}

// İlk birleştirme: en sık yan yana duran çift, okla yeni tokenına.
function ilkSahnesi(h: Hesap): StatePatch {
  const y = 206;
  return {
    ...cumleSahnesi(h, 'ilk'),
    ...ikiDil((d) => {
      const m = h.ilk[d];
      const o: KartOgesi[] = [m.a, m.b, m.yeni].map((id, i) => ({ metin: kartYazisi(tokenBaytlari(id, [m])), alt: String(id), tur: i === 2 ? 'yeni' : 'kagit' }));
      const x = [BANT.sol, BANT.sol + 36, BANT.sol + 112];
      return kartYamasi('cift', d, o, o.map((k, i) => ({ x: x[i]!, y, w: 30 })));
    }),
    'ok-cift': { x1: BANT.sol + 74, y1: y + 15, x2: BANT.sol + 104, y2: y + 15 },
    ...yaziYamasi('ciftSayi', BANT.sol + 156, y + 20, 'ciftSayi', { hiza: 'start', boy: 'kucuk' }),
  };
}

function bicimSahnesi(h: Hesap): StatePatch {
  return ikiDil((d) => {
    const yama: StatePatch = {};
    h[d].bicim.forEach((t, k) => Object.assign(yama, dizi(`bicim${k}`, d, t, BICIM.y + k * BICIM.satir, false, BICIM.satir)));
    return yama;
  });
}

// İki dizi alt alta, ikisi de iki sayfada: üstte birinci, altta ikinci; her birinin üstünde adı ve token sayısı.
function karsilastirmaSahnesi(ust: readonly Token[], altT: readonly Token[], ustAd: string, altAd: string): StatePatch {
  const a = ortakDizi('ust', ust, 62);
  const sonY = Math.max(...a.yerler.map((y) => y.y));
  const altY = sonY + SIK + 26;
  const b = ortakDizi('alt', altT, altY);
  return {
    ...yaziYamasi('grupUst', BANT.sol, 54, ustAd, { hiza: 'start', boy: 'kucuk' }),
    ...a.yama,
    ...yaziYamasi('grupAlt', BANT.sol, altY - 8, altAd, { hiza: 'start', boy: 'kucuk' }),
    ...b.yama,
  };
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

// Adım iki dilin sahnesine göre seçilir: kök bölünmüşse erken, ekli bir biçim tek token olmuşsa tam. İngilizcede
// cats 130 birleştirmede, Türkçede kediler 150'de tek token olur.
function eklerAdimi(h: Hesap): string {
  const iki = [h.tr.bicim, h.en.bicim];
  if (iki.some((b) => b[0]!.length > 1)) return 'ekler-erken';
  return iki.some((b) => b.slice(1).some((t) => t.length === 1)) ? 'ekler-tam' : 'ekler';
}

function sahneler(h: Hesap): Sahne[] {
  const kelime: Sahne = { id: 'kelime', sure: 1000, sahne: { ...cumleSahnesi(h, 'kelime'), ...baslik('kelimeBaslik'), ...alt('kelime') } };
  const kelimeEk: Sahne = { id: 'kelime-ekler', sure: 1100, sahne: { ...kelimeBicimSahnesi(h), ...baslik('kelimeBaslik'), ...alt('kelimeEkler', 'sozluk') } };
  const bayt: Sahne = { id: 'bayt', sure: 1100, sahne: { ...cumleSahnesi(h, 'bayt'), ...baslik('baytBaslik'), ...alt('bayt', 'baytSari') } };
  const karsilastir = (id: string, ustAd: string, altAd: string): Sahne => ({
    id,
    sure: 1200,
    sahne: { ...karsilastirmaSahnesi(h.turkce, h.ingilizce, ustAd, altAd), ...baslik('karsilastirBaslik'), ...alt(id === 'karsilastir' ? 'karsilastir' : 'yontemKarsilastir') },
  });
  let liste: Sahne[];
  if (h.yontem === YONTEM.kelime) {
    liste = [kelime, kelimeEk, karsilastir('kelime-karsilastir', 'turkceKelime', 'ingilizceKelime')];
  } else if (h.yontem === YONTEM.karakter) {
    const karakter = { ...cumleSahnesi(h, 'karakter'), ...baslik('karakterBaslik') };
    liste = [
      { id: 'karakter', sure: 1000, sahne: { ...karakter, ...alt('karakter', 'karakterSari') } },
      { id: 'karakter-sozluk', sure: 1100, sahne: { ...karakter, ...alt('karakterSozluk', 'karakterUzun') } },
      karsilastir('karakter-karsilastir', 'turkceKarakter', 'ingilizceKarakter'),
    ];
  } else if (h.yontem === YONTEM.bayt) {
    liste = [bayt, { id: 'bayt-sozluk', sure: 1100, sahne: { ...bayt.sahne, ...alt('baytSozluk', 'baytUzun') } }, karsilastir('bayt-karsilastir', 'turkceBayt', 'ingilizceBayt')];
  } else {
    liste = [
      kelime,
      kelimeEk,
      bayt,
      { id: 'ilk-birlesme', sure: 1200, sahne: { ...ilkSahnesi(h), ...baslik('ilkBaslik'), ...alt('ilk') } },
      { id: 'bpe', sure: 1200, sahne: { ...cumleSahnesi(h, 'bpe'), ...baslik('bpeBaslik'), ...alt('bpe', 'bpeSozluk') } },
      { id: eklerAdimi(h), sure: 1200, sahne: { ...bicimSahnesi(h), ...baslik('eklerBaslik'), ...alt('ekler', 'eklerSayi') } },
      karsilastir('karsilastir', 'turkceBpe', 'ingilizceBpeAd'),
      {
        id: 'ingilizce',
        sure: 1200,
        sahne: { ...karsilastirmaSahnesi(h.tr.bpe, h.ingilizceBpe, 'turkceBpe', 'turkceIngilizceBpe'), ...baslik('ingilizceBaslik'), ...alt('ingilizce') },
      },
    ];
  }
  const son = liste.at(-1)!;
  const ozet = Object.fromEntries(Object.entries({ ...son.sahne, ...alt('ozet') }).filter(([id]) => id !== 'yazi-alt-iki'));
  return [...liste, { id: 'ozet', sure: 600, sahne: ozet }];
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = {
    cumle: h.cumle,
    yontem: h.yontem,
    birlesme: h.birlesme,
    sozlukTurkce: SOZLUK.tr.length,
    sozlukIngilizce: SOZLUK.en.length,
    formTr: BICIMLER.tr.length,
    formEn: BICIMLER.en.length,
    harfTr: h.tr.harf,
    harfEn: h.en.harf,
  };
  const hesap = {
    kelimeTr: h.tr.kelime.length,
    kelimeEn: h.en.kelime.length,
    karakterTr: h.tr.karakter.length,
    karakterEn: h.en.karakter.length,
    baytTr: h.tr.bayt.length,
    baytEn: h.en.bayt.length,
    ikiBaytTr: h.tr.ikiBayt,
    ikiBaytEn: h.en.ikiBayt,
    ilkSayiTr: h.ilk.tr.sayi,
    ilkSayiEn: h.ilk.en.sayi,
    ilkTokenTr: h.tr.ilk.length,
    ilkTokenEn: h.en.ilk.length,
    tokenTr: h.tr.bpe.length,
    tokenEn: h.en.bpe.length,
    ogrenilenTr: h.B.tr.length,
    ogrenilenEn: h.B.en.length,
    ogrenilenIngilizce: h.B.en.length,
    sozlukBpeTr: 256 + h.B.tr.length,
    sozlukBpeEn: 256 + h.B.en.length,
    parcaliTr: h.tr.parcali,
    parcaliEn: h.en.parcali,
    turkce: h.turkce.length,
    ingilizce: h.ingilizce.length,
    ingilizceBpe: h.ingilizceBpe.length,
  };
  return { timeline: { initial: { deger, hesap }, steps: adimlar(sahneler(h)) } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'tokenizasyon',
  sira: 2,
  sahne: { tur: 'bant' },
  onKosul: ['diziler/dizi-verisi'],
  ilgili: ['diziler/kelime-gommeleri', 'diziler/dil-modeli'],
  girdiler: [
    { id: 'cumle', min: 0, max: CUMLELER.length - 1, adim: 1, varsayilan: VARSAYILAN.cumle },
    { id: 'yontem', min: 0, max: 3, adim: 1, varsayilan: VARSAYILAN.yontem },
    { id: 'birlesme', min: 10, max: EN_COK, adim: 10, varsayilan: VARSAYILAN.birlesme },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [
        h.tr.kelime.length,
        h.en.kelime.length,
        h.tr.karakter.length,
        h.en.karakter.length,
        h.tr.bayt.length,
        h.en.bayt.length,
        h.ilk.tr.a,
        h.ilk.tr.b,
        h.ilk.tr.sayi,
        h.ilk.en.sayi,
        h.B.tr.length,
        h.B.en.length,
        h.tr.bpe.length,
        h.en.bpe.length,
        h.ingilizceBpe.length,
        h.tr.parcali,
        h.en.parcali,
      ];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import re',
        'import numpy as np',
        '',
        'tr, en = CUMLELER[{cumle:t}]',
        'kelime = re.findall(r"\\w+|\\.", tr)',
        'karakter = list(tr)',
        'bayt = list(tr.encode())',
        'print(len(kelime), len(karakter),',
        '      len(bayt))',
        '',
        'D = r" ?\\w+| ?[^\\s\\w]+|\\s+"',
        'def baytlar(metin):',
        '    return [list(p.encode()) for p',
        '            in re.findall(D, metin)]',
        '',
        'def birlestir(p, a, b, yeni):',
        '    q, i = [], 0',
        '    while i < len(p):',
        '        if p[i:i + 2] == [a, b]:',
        '            q.append(yeni)',
        '            i += 2',
        '        else:',
        '            q.append(p[i])',
        '            i += 1',
        '    return q',
        '',
        'def egit(metin, adet):',
        '    P, B = baytlar(metin), []',
        '    for k in range(adet):',
        '        x = np.concatenate(',
        '            [p + [-1] for p in P])',
        '        s, t = x[:-1], x[1:]',
        '        c = s * 1000 + t',
        '        c = c[(s >= 0) & (t >= 0)]',
        '        if len(c) == 0:',
        '            break',
        '        u, i, n = np.unique(c,',
        '            return_index=True,',
        '            return_counts=True)',
        '        j = np.lexsort((i, -n))[0]',
        '        a, b = divmod(int(u[j]), 1000)',
        '        yeni = 256 + k',
        '        P = [birlestir(p, a, b, yeni)',
        '             for p in P]',
        '        B.append((a, b, int(n[j])))',
        '    return B',
        '',
        'M = 10 ** 9',
        'def kodla(metin, B):',
        '    r = {(a, b): k for k, (a, b, _)',
        '         in enumerate(B)}',
        '    T = []',
        '    for p in baytlar(metin):',
        '        while True:',
        '            s = [r.get(c, M) for c',
        '                 in zip(p, p[1:])]',
        '            k = min(s, default=M)',
        '            if k == M:',
        '                break',
        '            a, b, _ = B[k]',
        '            p = birlestir(p, a, b,',
        '                          256 + k)',
        '        T += p',
        '    return T',
        '',
        'n = {birlesme:t}',
        'Btr = egit(BPE_TR, n)',
        'Ben = egit(BPE_EN, n)',
        'print(Btr[0], Ben[0])',
        'print(len(kodla(tr, Btr)),',
        '      len(kodla(en, Ben)))',
        'print(len(kodla(tr, Ben)))',
      ],
      isaret: {
        kelime: [4, 5, 8],
        'kelime-ekler': [5],
        'kelime-karsilastir': [5, 8],
        karakter: [6, 8],
        'karakter-sozluk': [6],
        'karakter-karsilastir': [6, 8],
        bayt: [7, 9],
        'bayt-sozluk': [7],
        'bayt-karsilastir': [7, 9],
        'ilk-birlesme': [30, 31, 32, 33, 34, 37, 38, 39, 40, 41, 69],
        bpe: [49, 53, 54, 55, 56, 57, 60, 61, 66, 67, 70],
        'ekler-erken': [55, 56, 57, 60, 61],
        ekler: [55, 56, 57, 60, 61],
        'ekler-tam': [55, 56, 57, 60, 61],
        karsilastir: [67, 68, 70, 71],
        ingilizce: [68, 72],
        ozet: [27, 49],
      },
    },
    kutuphane: {
      kutuphane: 'tiktoken',
      satirlar: [
        'import tiktoken',
        '',
        'DESEN = (',
        `    r"'s|'t|'re|'ve|'m|'ll|'d"`,
        '    r"| ?\\p{L}+| ?\\p{N}+"',
        '    r"| ?[^\\s\\p{L}\\p{N}]+"',
        '    r"|\\s+(?!\\S)|\\s+")',
        '',
        '# egit: sıfırdan panelindeki BPE',
        'def tokenizer(metin, n):',
        '    bayt = [bytes([i])',
        '            for i in range(256)]',
        '    for a, b, _ in egit(metin, n):',
        '        bayt.append(bayt[a] + bayt[b])',
        '    return tiktoken.Encoding(',
        '        name="neuron101",',
        '        pat_str=DESEN,',
        '        mergeable_ranks={',
        '            v: k for k, v',
        '            in enumerate(bayt)},',
        '        special_tokens={})',
        '',
        'n = {birlesme:t}',
        'tr, en = CUMLELER[{cumle:t}]',
        'Etr = tokenizer(BPE_TR, n)',
        'Een = tokenizer(BPE_EN, n)',
        'T = Etr.encode(tr)',
        'parca = Etr.decode_single_token_bytes',
        'print([parca(t) for t in T])',
        'print(len(T), len(Een.encode(en)))',
        'print(len(Een.encode(tr)))',
        '',
        '# Gerçek bir tokenizer; ilk',
        '# kullanımda sözlüğünü indirir.',
        'o200k = tiktoken.get_encoding(',
        '    "o200k_base")',
        'print(len(o200k.encode(tr)),',
        '      len(o200k.encode(en)))',
      ],
      isaret: {
        kelime: [24],
        'kelime-ekler': [24],
        'kelime-karsilastir': [24],
        karakter: [24],
        'karakter-sozluk': [24],
        'karakter-karsilastir': [24],
        bayt: [11, 12],
        'bayt-sozluk': [11, 12],
        'bayt-karsilastir': [11, 12],
        'ilk-birlesme': [13, 14],
        bpe: [25, 27, 28, 29],
        'ekler-erken': [27, 28, 29],
        ekler: [27, 28, 29],
        'ekler-tam': [27, 28, 29],
        karsilastir: [25, 26, 30],
        ingilizce: [31, 35, 36, 37, 38],
        ozet: [15, 16, 17, 18, 19, 20, 21],
      },
    },
  },
});
