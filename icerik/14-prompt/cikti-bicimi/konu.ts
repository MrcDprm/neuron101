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
  type PromptKonusuAyari,
} from '@/lib/prompt-konusu.ts';
import { siparisGorevi, siparisVurgulari } from '@/lib/siparis-sahnesi.ts';
import V from '@/lib/prompt-cikti-bicimi.json';

// Çıktı biçimi: aynı sipariş mesajları üç promptla soruldu. Serbest prompt siparişi anlatmayı ister, ikinci prompt
// JSON ister ama alan adlarını vermez, üçüncüsü alan adlarını ve türlerini bir şemayla, bir de örnek cevapla verir.
// Üç ölçü vardır: cevapta JSON bulunabildi mi, cevabın tamamı JSON muydu, dört alan da doğru mu. Ana ölçü sonuncusu:
// cevabı bir programın kullanabilmesi için JSON'un ayrışması yetmez, alanların adı ve değeri de beklenen olmalıdır.
// Karar kaydı 010, bölüm 3.
const veri = veriOku(V);

const DILLER = [['tr', 'Tr'], ['en', 'En']] as const;
const OLCULER = [
  ['ayristi', 'Ayristi', 'JSON bulundu', 'JSON found'],
  ['dogrudan', 'Dogrudan', 'yalnızca JSON', 'only JSON'],
  ['tam', 'Tam', 'dört alan doğru', 'all four right'],
] as const;

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'tam',
  kisaAd: { tr: ['Serbest', 'JSON iste', 'Şema ve örnek'], en: ['Free text', 'Ask for JSON', 'Schema, example'] },
  // Serbest cevap düz yazıdır; JSON istenen türlerde cevap kod yazısıyla gösterilir.
  kod: (tur) => tur !== 'serbest',
  vurgu: (c, o, d) => siparisVurgulari(c, o, d),
  gorevBloklari: siparisGorevi(veri),
  puanAdimi: (o) => (o['ayristi'] === undefined ? 'puan-kayitsiz' : !o['ayristi'] ? 'puan-ayrismaz' : o['tam'] ? 'puan-tam' : 'puan-eksik'),
  ekAdimlar: () => [
    {
      id: 'olculer',
      sahne: ({ v, tur }, temel) => ({
        ...temel,
        ...oranYamasi(
          'olcu',
          OLCULER.map(([k, , tr, en]) => ({
            metinTr: tr,
            metinEn: en,
            degerTr: v.oranlar[`buyuk/${tur}/tr`]?.[k] ?? 0,
            degerEn: v.oranlar[`buyuk/${tur}/en`]?.[k] ?? 0,
          })),
        ),
      }),
    },
  ],
  hesapEk: ({ v, tur, ogeler }) => {
    const s: Record<string, number> = {};
    for (const [d, S] of DILLER) {
      // Seçilen türün üç ölçüsü ve alan ortalaması; her türün ilk iki ölçüsü.
      const o = v.oranlar[`buyuk/${tur}/${d}`] ?? {};
      for (const [k, K] of OLCULER) s[`secilen${K}${S}`] = 100 * (o[k] ?? 0);
      s[`secilenAlan${S}`] = 100 * (o['alan'] ?? 0);
      v.turler.forEach((t, i) => {
        const r = v.oranlar[`buyuk/${t.ad}/${d}`] ?? {};
        s[`ayristi${i}${S}`] = 100 * (r['ayristi'] ?? 0);
        s[`dogrudan${i}${S}`] = 100 * (r['dogrudan'] ?? 0);
      });
      const c = cevapOf(v, 'buyuk', tur, d, ogeler[d].id);
      s[`dogruAlan${S}`] = c ? 4 * Number(olcu(v.konu, tur, c.c, ogeler[d], d, [])['alan'] ?? 0) : 0;
    }
    return s;
  },
};

// Cevaptaki JSON'u üç yoldan arayan kısa bir eş; defterdeki json_bul aynı sırayı izler ve dizgelerin içindeki
// ayraçları da sayar.
const PUAN_SATIRLARI: readonly string[] = [
  'BLOK = r"```(?:json)?(.*?)```"',
  'AYRAC = r"(\\{.*\\})"',
  '',
  'def jsonu_bul(c):',
  '    c = c.strip()',
  '    for desen in (None, BLOK, AYRAC):',
  '        m = desen and re.search(',
  '            desen, c, re.S)',
  '        if desen and not m:',
  '            continue',
  '        g = m[1] if m else c',
  '        try:',
  '            v = json.loads(g)',
  '        except ValueError:',
  '            continue',
  '        return v, not m',
  '    return None, False',
  '',
  'ALAN = ["urun", "adet",',
  '        "sehir", "iade"]',
  '',
  'def puan(c, beklenen):',
  '    v, dogrudan = jsonu_bul(c)',
  '    if not isinstance(v, dict):',
  '        return False, False, False',
  '    tam = all(v.get(k) == beklenen[k]',
  '              for k in ALAN)',
  '    return True, dogrudan, tam',
  '',
  'print(puan(cevap, oge["cevap"]))',
  'p = [puan(sor(mesajlar(tur, o)),',
  '          o["cevap"]) for o in OGELER]',
  'for i, ad in enumerate(["ayristi",',
  '        "dogrudan", "tam"]):',
  '    print(ad, sum(x[i] for x in p)',
  '          / len(p))',
];
const PUAN: readonly (readonly [string, number])[] = [['def jsonu_bul', 14], ['def puan', 7]];

const sifirdan = kodSekmesi(
  'Python',
  [
    'import re',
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
  ],
  {
    gorev: ['oge = '],
    prompt: [['TURLER = {', turSatirlari(veri).length], 'tur = list', ['def mesajlar', 4]],
    cevap: [['def sor', 21], 'cevap = sor', 'print(cevap)'],
    'puan-tam': [...PUAN, 'print(puan'],
    'puan-eksik': [...PUAN, 'print(puan'],
    'puan-ayrismaz': [['def jsonu_bul', 14], 'print(puan'],
    'puan-kayitsiz': [...PUAN, 'print(puan'],
    olculer: [['def puan', 7]],
    oranlar: [['p = [puan', 6]],
    ozet: [['BLOK = ', 2], ['def jsonu_bul', 14]],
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
  slug: 'cikti-bicimi',
  sira: 6,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/ornekle-anlatmak'],
  ilgili: ['prompt/acik-talimat', 'prompt/prompt-zinciri'],
  girdiler: promptGirdileri(veri, { tur: 1, oge: 0 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
