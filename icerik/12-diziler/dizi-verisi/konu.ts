import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { sabitSayi } from '@/lib/bicim.ts';
import { DILLER, kimlikler, ORNEKLER, pencereler, SERI, type Dil } from '@/lib/dizi.ts';
import { BANT, kartYamasi, kartYerleri, pencereYamasi, seriYamasi, yaziYamasi, type KartOgesi } from '@/lib/bant-sahnesi.ts';

// Dizi verisi: bir pencere seri boyunca kayar, penceredeki değerler girdi, hemen sonrakiler hedef olur. Kaynak 0
// iki yıllık günlük sıcaklık, 1 küçük dünyanın bir metin akışı. Varsayılan bir haftalık pencere ve bir günlük ufuk:
// dünkü haftaya bakıp yarını tahmin etmek. Adım 1 iken komşu pencereler bir gün dışında aynı günleri paylaşır;
// karıştırılarak ayrılan test penceresinin hedefi bu yüzden neredeyse her zaman eğitimde görülmüştür.
const VARSAYILAN = { kaynak: 0, boy: 7, adim: 1, ufuk: 1 } as const;

// Zamana göre ayrımda ilk yüzde 80 eğitim: 584. günden önce biten pencereler eğitim, o gün ya da sonra başlayanlar test.
export const KESIM = Math.round(SERI.length * 0.8);
// Karıştırılarak ayrımın yerine geçen düzenli ayrım: her beşinci pencere teste gider. Sonuç rastgele karıştırmayla
// aynı türdendir ve tohumdan bağımsızdır.
export const TEST_ARALIGI = 5;

// Metin akışı: örnek cümleler arka arkaya, her dilde ilk 16 token. Gerçek dil modelleri de belgeleri arka arkaya
// ekleyip sabit boylu parçalara böler; cümle sonu da bir tokendır.
export const AKIS_BOYU = 16;
const akis = (dil: Dil): string[] => [4, 0, 1].flatMap((i) => ORNEKLER[i]![dil]).slice(0, AKIS_BOYU);

const YMIN = Math.floor(Math.min(...SERI)) - 1;
const YMAX = Math.ceil(Math.max(...SERI)) + 1;
const SERI_YER = { x: BANT.sol, y: 50, w: BANT.sag - BANT.sol, h: 80 } as const;
// Pencerenin kartları: girdi satırı ve hedef satırı, solda adlarıyla.
const KART_X = 96;
const SATIR = { girdi: 168, hedef: 234 } as const;
const ALT = { bir: 300, iki: 324 } as const;

export function hesapla(g: Readonly<Record<string, number>>) {
  const kaynak = Math.round(g['kaynak'] ?? VARSAYILAN.kaynak) === 1 ? 1 : 0;
  const boy = Math.min(8, Math.max(2, Math.round(g['boy'] ?? VARSAYILAN.boy)));
  const adim = Math.min(5, Math.max(1, Math.round(g['adim'] ?? VARSAYILAN.adim)));
  const ufuk = Math.min(3, Math.max(1, Math.round(g['ufuk'] ?? VARSAYILAN.ufuk)));
  const p = pencereler(SERI, boy, adim, ufuk);
  const son = (b: number) => b + boy + ufuk;
  const egitim = p.filter((w) => son(w.bas) <= KESIM).length;
  const test = p.filter((w) => w.bas >= KESIM).length;
  // Karıştırılmış ayrım: eğitim pencerelerinin gördüğü günler, girdi ve hedef birlikte. Test penceresinin hedef
  // günlerinden biri bu günlerdeyse model o değeri eğitimde görmüştür.
  const gorulen = new Array<boolean>(SERI.length).fill(false);
  p.forEach((w, i) => {
    if (i % TEST_ARALIGI !== TEST_ARALIGI - 1) for (let d = w.bas; d < son(w.bas); d++) gorulen[d] = true;
  });
  const karisik = p.filter((_, i) => i % TEST_ARALIGI === TEST_ARALIGI - 1);
  const sizan = karisik.filter((w) => Array.from({ length: ufuk }, (_, k) => w.bas + boy + k).some((d) => gorulen[d])).length;
  const metinAdet = Math.floor((AKIS_BOYU - boy - ufuk) / adim) + 1;
  return { kaynak, boy, adim, ufuk, p, egitim, test, karisik: karisik.length, sizan, sizinti: karisik.length ? (100 * sizan) / karisik.length : 0, metinAdet };
}

type Hesap = ReturnType<typeof hesapla>;

// Seri modunun kartları: penceredeki günlerin değerleri, altında gün numarası.
function seriKartlari(h: Hesap, bas: number): StatePatch {
  const yama: StatePatch = {};
  for (const dil of DILLER) {
    const oge = (gun: number, tur: 'girdi' | 'hedef'): KartOgesi => ({ metin: sabitSayi(SERI[gun]!, 1, dil), alt: String(gun + 1), tur });
    const girdi = Array.from({ length: h.boy }, (_, k) => oge(bas + k, 'girdi'));
    const hedef = Array.from({ length: h.ufuk }, (_, k) => oge(bas + h.boy + k, 'hedef'));
    const gy = kartYerleri(girdi, KART_X, SATIR.girdi);
    const hy = kartYerleri(hedef, KART_X, SATIR.hedef);
    Object.assign(yama, kartYamasi('girdi', dil, girdi, gy), kartYamasi('hedef', dil, hedef, hy), pencereYamasi('girdi', dil, gy, 0, h.boy, 'girdi'), pencereYamasi('hedef', dil, hy, 0, h.ufuk, 'hedef'));
  }
  return yama;
}

// Serinin üstündeki ince pencere: girdi ve hedef günleri ayrı renkte. En az 3 piksel geniş, görünsün diye.
function seriPenceresi(h: Hesap, bas: number, tur: 'girdi' | 'hedef', opacity = 1): StatePatch {
  const gun = (d: number) => SERI_YER.x + (d / (SERI.length - 1)) * SERI_YER.w;
  const [a, b] = tur === 'girdi' ? [bas, bas + h.boy - 1] : [bas + h.boy, bas + h.boy + h.ufuk - 1];
  const x = gun(a) - 1.5;
  return { [`pencere-seri-${tur}`]: { tur, x, y: SERI_YER.y - 4, w: Math.max(3, gun(b) - gun(a) + 3), h: SERI_YER.h + 8, opacity } };
}

// Metin modunun kartları: her token bir kart, altında sözlükteki kimlik numarası.
function metinKartlari(): { yama: StatePatch; yerler: Record<Dil, ReturnType<typeof kartYerleri>> } {
  const yama: StatePatch = {};
  const yerler = {} as Record<Dil, ReturnType<typeof kartYerleri>>;
  for (const dil of DILLER) {
    const kelimeler = akis(dil);
    const id = kimlikler(dil, kelimeler);
    const ogeler = kelimeler.map((k, i): KartOgesi => ({ metin: k, alt: String(id[i]) }));
    yerler[dil] = kartYerleri(ogeler, BANT.sol, 66);
    Object.assign(yama, kartYamasi('metin', dil, ogeler, yerler[dil]));
  }
  return { yama, yerler };
}

function metinPenceresi(h: Hesap, yerler: Record<Dil, ReturnType<typeof kartYerleri>>, bas: number): StatePatch {
  const yama: StatePatch = {};
  for (const dil of DILLER) {
    const turler = akis(dil).map((_, i) => (i >= bas && i < bas + h.boy ? 'girdi' : i >= bas + h.boy && i < bas + h.boy + h.ufuk ? 'hedef' : 'kagit'));
    Object.assign(
      yama,
      Object.fromEntries(turler.map((t, i) => [`token-metin-${dil}-${i}`, { tur: t }])),
      pencereYamasi('girdi', dil, yerler[dil], bas, bas + h.boy, 'girdi'),
      pencereYamasi('hedef', dil, yerler[dil], bas + h.boy, bas + h.boy + h.ufuk, 'hedef'),
    );
  }
  return yama;
}

const alt = (etiket: string, satir: 'bir' | 'iki' = 'bir') => yaziYamasi(`alt-${satir}`, BANT.sol, ALT[satir], etiket, { hiza: 'start', boy: 'kucuk' });

function seriAdimlari(h: Hesap): Step[] {
  const n = h.p.length;
  const ikinci = h.p[1]!.bas;
  const sonBas = h.p[n - 1]!.bas;
  // Karıştırılmış ayrımın bir örneği: dördüncü pencere teste gider, beşinci eğitimde kalır.
  const testBas = h.p[TEST_ARALIGI - 1]!.bas;
  const yanBas = h.p[TEST_ARALIGI]!.bas;
  const etiketler: StatePatch = {
    ...yaziYamasi('girdiAd', BANT.sol, SATIR.girdi + 20, 'girdi', { hiza: 'start' }),
    ...yaziYamasi('hedefAd', BANT.sol, SATIR.hedef + 20, 'hedef', { hiza: 'start' }),
  };
  return [
    {
      id: 'seri',
      duration: 900,
      patch: { ...seriYamasi('seri', SERI, SERI_YER.x, SERI_YER.y, SERI_YER.w, SERI_YER.h, YMIN, YMAX), ...yaziYamasi('baslik', BANT.sol, 34, 'seriBaslik', { hiza: 'start', boy: 'kucuk' }), ...alt('seri') },
    },
    { id: 'pencere', duration: 1100, patch: { ...seriPenceresi(h, 0, 'girdi'), ...seriPenceresi(h, 0, 'hedef'), ...seriKartlari(h, 0), ...etiketler, ...alt('pencere') } },
    { id: 'kaydir', duration: 1100, patch: { ...seriPenceresi(h, ikinci, 'girdi'), ...seriPenceresi(h, ikinci, 'hedef'), ...seriKartlari(h, ikinci), ...alt('kaydir') } },
    { id: 'adet', duration: 1100, patch: { ...seriPenceresi(h, sonBas, 'girdi'), ...seriPenceresi(h, sonBas, 'hedef'), ...seriKartlari(h, sonBas), ...alt('adet'), ...alt('boyut', 'iki') } },
    {
      id: 'zaman',
      duration: 1200,
      patch: {
        'seri-seri': { kesim: KESIM },
        ...seriPenceresi(h, h.p.filter((w) => w.bas + h.boy + h.ufuk <= KESIM).at(-1)!.bas, 'girdi'),
        ...seriPenceresi(h, h.p.find((w) => w.bas >= KESIM)!.bas, 'hedef'),
        ...alt('zaman'),
        ...alt('zamanSayi', 'iki'),
      },
    },
    {
      id: h.sizan > 0 ? 'karisik' : 'karisik-temiz',
      duration: 1200,
      patch: { 'seri-seri': { kesim: -1 }, ...seriPenceresi(h, yanBas, 'girdi'), ...seriPenceresi(h, testBas, 'hedef'), ...seriKartlari(h, testBas), ...alt('karisik'), ...alt('karisikSayi', 'iki') },
    },
    { id: 'ozet', duration: 500, patch: { 'yazi-alt-iki': null, ...alt('ozet') } },
  ];
}

function metinAdimlari(h: Hesap): Step[] {
  const { yama, yerler } = metinKartlari();
  const ikinci = h.adim;
  const sonBas = (h.metinAdet - 1) * h.adim;
  return [
    { id: 'metin', duration: 900, patch: { ...yama, ...yaziYamasi('baslik', BANT.sol, 34, 'metinBaslik', { hiza: 'start', boy: 'kucuk' }), ...alt('metin') } },
    { id: 'metin-pencere', duration: 1100, patch: { ...metinPenceresi(h, yerler, 0), ...alt('metinPencere') } },
    { id: 'metin-kaydir', duration: 1100, patch: { ...metinPenceresi(h, yerler, ikinci), ...alt('kaydir') } },
    { id: 'metin-adet', duration: 1100, patch: { ...metinPenceresi(h, yerler, sonBas), ...alt('metinAdet'), ...alt('metinBoyut', 'iki') } },
    { id: h.ufuk === 1 ? 'sonraki-kelime' : 'birkac-kelime', duration: 1200, patch: { ...metinPenceresi(h, yerler, 0), ...alt(h.ufuk === 1 ? 'sonraki' : 'birkac'), 'yazi-alt-iki': null } },
    { id: 'ozet', duration: 500, patch: { ...alt('ozet') } },
  ];
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = {
    kaynak: h.kaynak,
    boy: h.boy,
    adim: h.adim,
    ufuk: h.ufuk,
    gun: SERI.length,
    kesim: KESIM,
    test5: TEST_ARALIGI,
    ilk: SERI[0]!,
    ikinci: h.p[1]!.bas + 1,
    akis: AKIS_BOYU,
    pencereUzunluk: h.boy + h.ufuk,
  };
  const hesap = {
    adet: h.p.length,
    egitim: h.egitim,
    test: h.test,
    atilan: h.p.length - h.egitim - h.test,
    karisik: h.karisik,
    sizan: h.sizan,
    sizinti: h.sizinti,
    metinAdet: h.metinAdet,
  };
  const steps = h.kaynak === 0 ? seriAdimlari(h) : metinAdimlari(h);
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'dizi-verisi',
  sira: 1,
  sahne: { tur: 'bant' },
  onKosul: ['ornekten-ogrenmek/egitim-test'],
  ilgili: ['diziler/rnn', 'diziler/dil-modeli'],
  girdiler: [
    { id: 'kaynak', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.kaynak },
    { id: 'boy', min: 2, max: 8, adim: 1, varsayilan: VARSAYILAN.boy },
    { id: 'adim', min: 1, max: 5, adim: 1, varsayilan: VARSAYILAN.adim },
    { id: 'ufuk', min: 1, max: 3, adim: 1, varsayilan: VARSAYILAN.ufuk },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.p.length, h.egitim, h.test, h.karisik, h.sizan, h.metinAdet];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'seri = np.array(SERI)',
        'L = len(seri)',
        'boy, adim = {boy:t}, {adim:t}',
        'ufuk = {ufuk:t}',
        'n = (L - boy - ufuk) // adim + 1',
        'bas = np.arange(n) * adim',
        'i = bas[:, None] + np.arange(boy)',
        'j = i[:, -1:] + 1 + np.arange(ufuk)',
        'X, y = seri[i], seri[j]',
        'print(X.shape, y.shape)',
        '',
        'K = 584',
        'egitim = bas + boy + ufuk <= K',
        'test = bas >= K',
        'print(egitim.sum(), test.sum())',
        '',
        'k = np.arange(n) % 5 == 4',
        'gorulen = np.zeros(L, bool)',
        'for b in bas[~k]:',
        '    gorulen[b:b + boy + ufuk] = 1',
        'siz = gorulen[j[k]].any(1)',
        'print(siz.sum(), k.sum())',
      ],
      isaret: {
        seri: [3, 4],
        pencere: [9, 10, 11],
        kaydir: [8],
        adet: [7, 12],
        zaman: [14, 15, 16, 17],
        karisik: [19, 20, 21, 22, 23, 24],
        'karisik-temiz': [19, 20, 21, 22, 23, 24],
        metin: [3],
        'metin-pencere': [9, 10, 11],
        'metin-kaydir': [8],
        'metin-adet': [7],
        'sonraki-kelime': [10],
        'birkac-kelime': [10],
        ozet: [11],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import numpy as np',
        'import torch',
        'from numpy.lib.stride_tricks import (',
        '    sliding_window_view)',
        '',
        'seri = np.array(SERI)',
        'boy, adim = {boy:t}, {adim:t}',
        'ufuk = {ufuk:t}',
        'w = sliding_window_view(',
        '    seri, boy + ufuk)[::adim]',
        'X, y = w[:, :boy], w[:, boy:]',
        'print(X.shape, y.shape)',
        '',
        't = torch.tensor(seri)',
        'u = t.unfold(0, boy + ufuk, adim)',
        'print((u.numpy() == w).all())',
      ],
      isaret: {
        seri: [6],
        pencere: [9, 10, 11],
        kaydir: [10],
        adet: [12],
        zaman: [11],
        karisik: [11],
        'karisik-temiz': [11],
        metin: [6],
        'metin-pencere': [9, 10, 11],
        'metin-kaydir': [10],
        'metin-adet': [12],
        'sonraki-kelime': [11],
        'birkac-kelime': [11],
        ozet: [14, 15, 16],
      },
    },
  },
});
