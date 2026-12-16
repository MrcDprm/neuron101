import type { StatePatch } from '@root101/cekirdek';
import { yaziYamasi } from '@/lib/bant-sahnesi.ts';
import { konuTanimla } from '@/lib/konu.ts';
import { blokYamasi, cevapYamasi, MESAJ, oranYamasi } from '@/lib/mesaj-sahnesi.ts';
import {
  bloklar,
  CEVAP_EN_COK,
  cevapOf,
  ISTEK_SATIRLARI,
  kodSekmesi,
  MESAJ_SATIRLARI,
  olcu,
  promptDefterSonucu,
  promptGirdileri,
  promptUret,
  pyDizgesi,
  SAG,
  SDK_SATIRLARI,
  sigdir,
  turSatirlari,
  veriOku,
  type Dil,
  type PromptKonusuAyari,
  type PromptVerisi,
} from '@/lib/prompt-konusu.ts';
import { siparisGorevi, siparisVurgulari } from '@/lib/siparis-sahnesi.ts';
import V from '@/lib/prompt-prompt-olcmek.json';
import H from '@/lib/prompt-prompt-olcmek-hakem.json';

// Promptu ölçmek: ünitenin kapanışı. Sipariş setinde ilk prompt ve hatalara göre düzeltilmiş prompt karşılaştırılır.
// Setin ilk yarısı geliştirme, ikinci yarısı deneme içindir; promptu düzeltirken yalnızca geliştirme yarısına
// bakılır, deneme yarısı düzeltmenin başka mesajlarda da işe yarayıp yaramadığını söyler. Kodla puanlanamayan işler
// için ikinci yol hakem olarak modeldir: açık talimat konusunun özetleri elle notlandı, aynı model hakem olarak
// notlandırdı ve iki not karşılaştırılır. Karar kaydı 010, bölüm 3.
const veri = veriOku(V);
const hakem = veriOku(H);

const DILLER = [['tr', 'Tr'], ['en', 'En']] as const;
const YARI = Math.ceil(veri.ogeler.tr.length / 2);
const HAKEM_ADI: Readonly<Record<Dil, string>> = { tr: 'Hakem', en: 'Judge' };

// Bir türün tam doğru cevap oranı, setin verilen aralığındaki öğelerde; kayıt yoksa öğe sayılmaz.
function tamOrani(tur: string, d: Dil, bas: number, son: number): number {
  const sonuclar = veri.ogeler[d].slice(bas, son).flatMap((o) => {
    const c = cevapOf(veri, 'buyuk', tur, d, o.id);
    return c ? [Number(olcu(veri.konu, tur, c.c, o, d, [])['tam'] ?? 0)] : [];
  });
  return sonuclar.length ? (100 * sonuclar.reduce((t, x) => t + x, 0)) / sonuclar.length : 0;
}

// Hakemin her özet için kararı ve elle verilen notla uyumu; kaydı olmayan özet sayılmaz.
function hakemSonuclari(v: PromptVerisi, d: Dil) {
  return v.ogeler[d].flatMap((o) => {
    const c = cevapOf(v, 'buyuk', 'hakem', d, o.id);
    return c ? [{ etiket: o.etiket === true, ...(olcu(v.konu, 'hakem', c.c, o, d, []) as { karar: boolean; uyum: boolean }) }] : [];
  });
}

const hakemOgesi = (d: Dil, i: number) => hakem.ogeler[d][Math.min(i, hakem.ogeler[d].length - 1)]!;

// Hakem adımı: solda hakemin promptu, sağda hakemin cevabı; sağ başlık o özete elle verilen nottur.
function hakemSahnesi(i: number): StatePatch {
  const yama: StatePatch = {};
  for (const [d] of DILLER) {
    const o = hakemOgesi(d, i);
    const b = sigdir(bloklar(hakem, 'hakem', d, o.id));
    const c = cevapOf(hakem, 'buyuk', 'hakem', d, o.id);
    Object.assign(
      yama,
      blokYamasi('p', d, b),
      cevapYamasi('model', d, HAKEM_ADI[d], c?.c ?? (d === 'tr' ? 'Bu isteğin kaydı henüz yok.' : 'This request has not been recorded yet.'), { enCok: CEVAP_EN_COK }),
      yaziYamasi(`sag-${d}`, SAG.x, SAG.baslikY, o.etiket ? 'baslikNotDogru' : 'baslikNotYanlis', { hiza: 'start', boy: 'kucuk', dil: d }),
    );
  }
  return { ...yama, ...yaziYamasi('sol', MESAJ.sol, SAG.baslikY, 'baslikHakem', { hiza: 'start', boy: 'kucuk' }) };
}

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'tam',
  kisaAd: { tr: ['İlk prompt', 'Düzeltilmiş'], en: ['First prompt', 'Revised'] },
  kod: () => true,
  vurgu: (c, o, d) => siparisVurgulari(c, o, d),
  gorevBloklari: siparisGorevi(veri),
  puanAdimi: (o) => (o['tam'] === undefined ? 'puan-kayitsiz' : o['tam'] ? 'puan-tam' : 'puan-eksik'),
  sonrakiAdimlar: ({ secim }) => [
    {
      id: 'ayrim',
      sahne: ({ v }, temel) => ({
        ...temel,
        ...oranYamasi(
          'ayrim',
          v.turler.flatMap((t, i) => {
            // Dört çubuk yan yana; adlar kısa olmalı.
            const ad = { tr: ['İlk', 'Yeni'], en: ['First', 'Revised'] };
            return [
              { metinTr: `${ad.tr[i]}, geliştirme`, metinEn: `${ad.en[i]}, dev`, degerTr: tamOrani(t.ad, 'tr', 0, YARI) / 100, degerEn: tamOrani(t.ad, 'en', 0, YARI) / 100 },
              { metinTr: `${ad.tr[i]}, deneme`, metinEn: `${ad.en[i]}, test`, degerTr: tamOrani(t.ad, 'tr', YARI, v.ogeler.tr.length) / 100, degerEn: tamOrani(t.ad, 'en', YARI, v.ogeler.tr.length) / 100 },
            ];
          }),
          2 * secim.tur + (secim.oge < YARI ? 0 : 1),
        ),
      }),
    },
    { id: 'hakem', sure: 1300, sahne: () => hakemSahnesi(secim.oge) },
    {
      id: 'uyum',
      sahne: () => {
        const oran = (f: (d: Dil) => number) => ({ degerTr: f('tr'), degerEn: f('en') });
        const pay = (d: Dil, k: (s: ReturnType<typeof hakemSonuclari>[number]) => boolean, s = hakemSonuclari(hakem, d)) => (s.length ? s.filter(k).length / s.length : 0);
        const yakalanan = (d: Dil) => {
          const yanlis = hakemSonuclari(hakem, d).filter((s) => !s.etiket);
          return yanlis.length ? yanlis.filter((s) => s.uyum).length / yanlis.length : 0;
        };
        return {
          ...hakemSahnesi(secim.oge),
          ...oranYamasi('uyum', [
            { metinTr: 'Elle notla aynı', metinEn: 'Matches the hand label', ...oran((d) => pay(d, (s) => s.uyum)) },
            { metinTr: 'Karar verdi', metinEn: 'Gave a verdict', ...oran((d) => pay(d, (s) => s.karar)) },
            { metinTr: 'Yanlış özeti buldu', metinEn: 'Caught a wrong summary', ...oran(yakalanan) },
          ]),
        };
      },
    },
  ],
  hesapEk: ({ v, tur, ogeler }) => {
    const s: Record<string, number> = { yari: YARI, hakemSayisi: hakem.ogeler.tr.length };
    for (const [d, S] of DILLER) {
      const c = cevapOf(v, 'buyuk', tur, d, ogeler[d].id);
      s[`dogruAlan${S}`] = c ? 4 * Number(olcu(v.konu, tur, c.c, ogeler[d], d, [])['alan'] ?? 0) : 0;
      v.turler.forEach((t, i) => {
        s[`gelis${i}${S}`] = tamOrani(t.ad, d, 0, YARI);
        s[`deneme${i}${S}`] = tamOrani(t.ad, d, YARI, v.ogeler[d].length);
      });
      const h = hakemSonuclari(hakem, d);
      const n = Math.max(1, h.length);
      s[`uyum${S}`] = (100 * h.filter((x) => x.uyum).length) / n;
      s[`karar${S}`] = (100 * h.filter((x) => x.karar).length) / n;
      s[`yanlis${S}`] = hakem.ogeler[d].filter((o) => o.etiket === false).length;
      s[`yakalanan${S}`] = h.filter((x) => !x.etiket && x.uyum).length;
      s[`hakemKayit${S}`] = h.length;
    }
    return s;
  },
};

const PUAN_SATIRLARI: readonly string[] = [
  'def jsonu_bul(c):',
  '    c = c.strip()',
  '    if c.startswith("```"):',
  '        c = c.strip("`")',
  '        c = c.removeprefix("json")',
  '    try:',
  '        return json.loads(c)',
  '    except ValueError:',
  '        return None',
  '',
  '# Defterdeki puanlama büyük küçük',
  '# harfi ve Türkçe harfleri katlar.',
  'def tam(c, beklenen):',
  '    v = jsonu_bul(c)',
  '    if not isinstance(v, dict):',
  '        return False',
  '    return all(v.get(k) == b for k, b',
  '               in beklenen.items())',
  '',
  'print(tam(cevap, oge["cevap"]))',
  '',
  `GELIS = OGELER[:${YARI}]`,
  `DENEME = OGELER[${YARI}:]`,
  '',
  'def oran(tur, ogeler):',
  '    return sum(tam(sor(mesajlar(',
  '        tur, o)), o["cevap"])',
  '        for o in ogeler) / len(ogeler)',
  '',
  'for tur in TURLER:',
  '    print(tur, oran(tur, GELIS),',
  '          oran(tur, DENEME))',
];

// Hakem: aynı model, e-postayı ve özeti okuyup son satıra karar yazar. Karar son kelimedir; sitedeki puanlama
// Türkçe harfleri de katlar.
const HAKEM_SATIRLARI: readonly string[] = [
  '',
  'HAKEM = (',
  ...pyDizgesi(hakem.metinler[hakem.bloklar['hakem']!.tr[hakem.ogeler.tr[0]!.id]![0]![1]]!, 4),
  '    "\\n\\nE-posta:\\n{eposta}"',
  '    "\\n\\nÖzet:\\n{ozet}")',
  '',
  '# OZETLER: elle notlanmış özetler;',
  '# defterdeki CEVAPLAR ve OGELER.',
  'def karar(c):',
  '    k = c.split() or [""]',
  '    son = k[-1].strip("*.")',
  '    if son in ("DOĞRU", "CORRECT"):',
  '        return True',
  '    if son in ("YANLIŞ", "WRONG"):',
  '        return False',
  '    return None',
  '',
  'def hakem(eposta, ozet):',
  '    alanlar = {"eposta": eposta,',
  '               "ozet": ozet}',
  '    return karar(sor([{',
  '        "role": "user",',
  '        "content": doldur(',
  '            HAKEM, alanlar)}]))',
  '',
  'uyan = sum(',
  '    hakem(o["eposta"], o["ozet"])',
  '    == o["etiket"] for o in OZETLER)',
  'print(uyan / len(OZETLER))',
];

const sifirdan = kodSekmesi(
  'Python',
  [
    'import json',
    ...ISTEK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'cevap = sor(mesajlar(tur, oge))',
    'print(cevap)',
    '',
    ...PUAN_SATIRLARI,
    ...HAKEM_SATIRLARI,
  ],
  {
    gorev: ['oge = '],
    prompt: [['TURLER = {', turSatirlari(veri).length], 'tur = list'],
    cevap: [['def sor', 21], 'cevap = sor', 'print(cevap)'],
    'puan-tam': [['def jsonu_bul', 9], ['def tam', 6], 'print(tam'],
    'puan-eksik': [['def jsonu_bul', 9], ['def tam', 6], 'print(tam'],
    'puan-kayitsiz': [['def jsonu_bul', 9], ['def tam', 6], 'print(tam'],
    oranlar: [['def oran', 4]],
    ayrim: [['GELIS = ', 2], ['for tur in', 3]],
    hakem: [['HAKEM = (', 3], ['def karar', 8], ['def hakem', 7]],
    uyum: [['uyan = sum', 4]],
    ozet: [['GELIS = ', 2]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [...SDK_SATIRLARI, ...turSatirlari(veri), '', ...MESAJ_SATIRLARI, 'oge = OGELER[{oge:t}]', 'tur = list(TURLER)[{tur:t}]', 'print(sor(mesajlar(tur, oge)))'],
  {
    gorev: ['oge = '],
    prompt: ['TURLER = {', 'tur = list'],
    cevap: [['istemci = OpenAI(', 5], ['def sor', 10], 'print(sor'],
  },
);

export default konuTanimla({
  unite: 'prompt',
  slug: 'prompt-olcmek',
  sira: 12,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/cikti-bicimi', 'ornekten-ogrenmek/egitim-test'],
  ilgili: ['prompt/acik-talimat', 'prompt/ornekle-anlatmak'],
  girdiler: promptGirdileri(veri, { tur: 0, oge: 9 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
