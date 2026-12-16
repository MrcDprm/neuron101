import { konuTanimla } from '@/lib/konu.ts';
import { oranYamasi } from '@/lib/mesaj-sahnesi.ts';
import {
  cevapOf,
  ISTEK_SATIRLARI,
  kodSekmesi,
  MESAJ_SATIRLARI,
  olcu,
  promptDefterSonucu,
  promptGirdileri,
  promptUret,
  SDK_SATIRLARI,
  turSatirlari,
  veriOku,
  type Dil,
  type PromptKonusuAyari,
} from '@/lib/prompt-konusu.ts';
import { siparisGorevi, siparisVurgulari } from '@/lib/siparis-sahnesi.ts';
import V from '@/lib/prompt-ornekle-anlatmak.json';

// Örneklerle anlatmak: aynı sipariş mesajları 0, 1, 3 ve 5 örnekli promptlarla iki modele soruldu. Talimat dört türde
// de aynıdır; örnekler havuzdaki çözülmüş mesajlardır ve konuşmaya kullanıcı ve model mesajı çifti olarak girer.
// Ana ölçü tam: cevabın dört alanının da doğru olması. Bir programın siparişi işleyebilmesi için tek bir yanlış alan
// yeter; alan ortalaması bunu gizler. Şehir alanı ilçe adından ilin bulunmasını ister ve en çok o yanlış yazılır;
// alanlar adımı bunu ayrıca gösterir. Karar kaydı 010, bölüm 2 ve 3.
const veri = veriOku(V);

const DILLER = [['tr', 'Tr'], ['en', 'En']] as const;
const MODELLER = [['buyuk', ''], ['kucuk', 'K']] as const;
const ALANLAR = [
  ['urun', 'Urun', 'ürün', 'product'],
  ['adet', 'Adet', 'adet', 'quantity'],
  ['sehir', 'Sehir', 'şehir', 'city'],
  ['iade', 'Iade', 'iade', 'return'],
] as const;

// Bir türün bir dildeki ortalama giriş tokenı, iki modelin bütün kayıtlarından. İki model aynı tokenlayıcıyı
// kullanır; promptun token sayısı modelden bağımsızdır. Kayıt yoksa null.
function girisOrtalamasi(tur: string, d: Dil): number | null {
  const g = veri.modeller.flatMap((m) => Object.values(veri.cevaplar[m]?.[tur]?.[d] ?? {}).flatMap((l) => l.flatMap((c) => (typeof c?.g === 'number' ? [c.g] : []))));
  return g.length ? g.reduce((t, x) => t + x, 0) / g.length : null;
}

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'tam',
  kisaAd: { tr: ['Örneksiz', '1 örnek', '3 örnek', '5 örnek'], en: ['Zero-shot', '1 example', '3 examples', '5 examples'] },
  kod: () => true,
  vurgu: (c, o, d) => siparisVurgulari(c, o, d),
  gorevBloklari: siparisGorevi(veri),
  puanAdimi: (o) => (o['tam'] === undefined ? 'puan-kayitsiz' : o['tam'] ? 'puan-tam' : 'puan-eksik'),
  ekAdimlar: () => [
    {
      id: 'alanlar',
      sahne: ({ v, tur }, temel) => ({
        ...temel,
        ...oranYamasi(
          'alan',
          ALANLAR.map(([k, , tr, en]) => ({
            metinTr: tr,
            metinEn: en,
            degerTr: v.oranlar[`buyuk/${tur}/tr`]?.[`alan_${k}`] ?? 0,
            degerEn: v.oranlar[`buyuk/${tur}/en`]?.[`alan_${k}`] ?? 0,
          })),
        ),
      }),
    },
  ],
  hesapEk: ({ v, tur, ogeler, secim }) => {
    const s: Record<string, number> = { ornekSayisi: v.turler[secim.tur]!.ornek_sayisi };
    const ilk = v.turler[0]!.ad;
    const son = v.turler[v.turler.length - 1]!.ad;
    for (const [d, S] of DILLER) {
      for (const [m, M] of MODELLER) {
        const o = v.oranlar[`${m}/${tur}/${d}`] ?? {};
        for (const [k, K] of ALANLAR) s[`alan${K}${M}${S}`] = 100 * (o[`alan_${k}`] ?? 0);
        const c = cevapOf(v, m, tur, d, ogeler[d].id);
        s[`dogruAlan${M}${S}`] = c ? 4 * Number(olcu(v.konu, tur, c.c, ogeler[d], d, [])['alan'] ?? 0) : 0;
        // Büyük modelin kayıt sayısı kurucunun n alanındadır.
        if (M) s[`n${M}${S}`] = o['n'] ?? 0;
      }
      v.turler.forEach((t, i) => {
        s[`sehir${i}${S}`] = 100 * (v.oranlar[`buyuk/${t.ad}/${d}`]?.['alan_sehir'] ?? 0);
        s[`sehirK${i}${S}`] = 100 * (v.oranlar[`kucuk/${t.ad}/${d}`]?.['alan_sehir'] ?? 0);
      });
      const a = girisOrtalamasi(ilk, d);
      const b = girisOrtalamasi(son, d);
      s[`girisFark${S}`] = a !== null && b !== null ? b - a : 0;
    }
    return s;
  },
};

// Az örnekli prompt: havuzdaki ilk k örnek, son kullanıcı mesajıyla aynı şablonla sorulur ve doğru cevabıyla
// birlikte sorudan önce eklenir. scripts/prompt_plan.py'deki mesajlari_kur ile aynı istek çıkar.
const ORNEK_SATIRLARI: readonly string[] = [
  'ORNEK = {',
  ...veri.turler.map((t) => `    "${t.ad}": ${t.ornek_sayisi},`),
  '}',
  '',
  'def ornekli(tur, alanlar):',
  '    m = mesajlar(tur, alanlar)',
  '    ekler = []',
  '    for o in HAVUZ[:ORNEK[tur]]:',
  '        ekler += mesajlar(tur, o)[-1:]',
  '        ekler.append({',
  '            "role": "assistant",',
  '            "content": json.dumps(',
  '                o["cevap"],',
  '                ensure_ascii=False)})',
  '    return m[:-1] + ekler + m[-1:]',
  '',
];
const KUCUK_SATIRLARI: readonly string[] = ['# Küçük model için sor içindeki', '# model adı openai/gpt-oss-20b olur.', ''];
const ORNEKLI = ['def ornekli', 11] as const;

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
  'v = jsonu_bul(cevap) or {}',
  'for k, b in oge["cevap"].items():',
  '    print(k, v.get(k) == b)',
  'print(tam(cevap, oge["cevap"]))',
  'dogru = sum(tam(sor(ornekli(',
  '    tur, o)), o["cevap"])',
  '    for o in OGELER)',
  'print(dogru / len(OGELER))',
];
const PUAN: readonly (readonly [string, number])[] = [['def jsonu_bul', 9], ['def tam', 6]];

const sifirdan = kodSekmesi(
  'Python',
  [
    ...ISTEK_SATIRLARI,
    ...KUCUK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    ...ORNEK_SATIRLARI,
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'cevap = sor(ornekli(tur, oge))',
    'print(cevap)',
    '',
    ...PUAN_SATIRLARI,
  ],
  {
    gorev: ['oge = '],
    prompt: [['TURLER = {', turSatirlari(veri).length], ['ORNEK = {', veri.turler.length + 2], ORNEKLI, 'tur = list'],
    cevap: [['def sor', 21], 'cevap = sor', 'print(cevap)'],
    'puan-tam': [...PUAN, 'print(tam'],
    'puan-eksik': [...PUAN, 'print(tam'],
    'puan-kayitsiz': [...PUAN, 'print(tam'],
    alanlar: [['v = jsonu_bul', 3]],
    oranlar: [['dogru = sum', 4]],
    model: [['# Küçük model', 2]],
    ozet: [ORNEKLI],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [
    'import json',
    ...SDK_SATIRLARI,
    ...KUCUK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    ...ORNEK_SATIRLARI,
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'print(sor(ornekli(tur, oge)))',
  ],
  {
    gorev: ['oge = '],
    prompt: ['TURLER = {', ORNEKLI, 'tur = list'],
    cevap: [['istemci = OpenAI(', 5], ['def sor', 10], 'print(sor'],
    model: [['# Küçük model', 2]],
  },
);

export default konuTanimla({
  unite: 'prompt',
  slug: 'ornekle-anlatmak',
  sira: 5,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/acik-talimat'],
  ilgili: ['prompt/cikti-bicimi', 'prompt/prompt-olcmek'],
  girdiler: promptGirdileri(veri, { tur: 0, oge: 0 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
