import { konuTanimla } from '@/lib/konu.ts';
import { cumleSayisi, kuralUyumu } from '@/lib/prompt.ts';
import {
  cevapOf,
  ISTEK_SATIRLARI,
  kodSekmesi,
  MESAJ_SATIRLARI,
  promptDefterSonucu,
  promptGirdileri,
  promptUret,
  SDK_SATIRLARI,
  turSatirlari,
  veriOku,
  type PromptKonusuAyari,
} from '@/lib/prompt-konusu.ts';
import V from '@/lib/prompt-sistem-promptu.json';

// Rol ve sistem promptu: dükkanın belgesi sayfanın dilinde, müşterinin sorusu öteki dilde. Kural, cevabın sayfanın
// dilinde ve en çok iki cümle olmasıdır. Aynı kural hiç yazılmaz, kullanıcı mesajına yazılır ya da bir rolle birlikte
// sistem promptuna konur. Ölçü kodla yapılır: cevabın dili ve cümle sayısı. Karar kaydı 010, bölüm 3.
const veri = veriOku(V);

const DILLER = [
  ['tr', 'Tr'],
  ['en', 'En'],
] as const;

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'kural',
  kisaAd: { tr: ['Kural yok', 'Kullanıcı mesajında', 'Sistem promptunda'], en: ['No rule', 'In user message', 'In system prompt'] },
  // Kuralın iki koşulu: cevabın cümle sayısı ve tutan koşul sayısı; her türün dil ve uzunluk oranları, kayıtlı cevap
  // sayısı. Kaydı olmayan cevapta koşullar sayılmaz.
  hesapEk: ({ v, tur, ogeler }) => {
    const [buyuk] = v.modeller;
    const sonuc: Record<string, number> = {};
    for (const [d, s] of DILLER) {
      const c = cevapOf(v, buyuk!, tur, d, ogeler[d].id);
      const k = c ? kuralUyumu(c.c, d) : { dil: false, uzunluk: false };
      sonuc[`cumle${s}`] = c ? cumleSayisi(c.c) : 0;
      sonuc[`kosul${s}`] = Number(k.dil) + Number(k.uzunluk);
      v.turler.forEach((t, i) => {
        const o = v.oranlar[`${buyuk}/${t.ad}/${d}`];
        sonuc[`dil${i}${s}`] = 100 * (o?.['dil'] ?? 0);
        sonuc[`uzunluk${i}${s}`] = 100 * (o?.['uzunluk'] ?? 0);
        sonuc[`kayit${i}${s}`] = o?.['n'] ?? 0;
      });
    }
    return sonuc;
  },
};

const PUAN: readonly (readonly [string, number])[] = [['def dil', 8], ['def cumle', 5], ['def kural', 3]];
const sifirdan = kodSekmesi(
  'Python',
  [
    'import re',
    ...ISTEK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    '# OGELER, BELGE ve sorunun öteki',
    '# dildeki hali KARSI defterde.',
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'alan = dict(oge, belge=BELGE,',
    '    soru=KARSI[oge["id"]])',
    'cevap = sor(mesajlar(tur, alan))',
    'print(cevap)',
    '',
    '# Defterdeki listeler daha uzun.',
    'TR = {"ve", "bir", "bu", "için"}',
    'EN = {"the", "and", "is", "you"}',
    '',
    'def dil(c):',
    '    k = re.findall(',
    '        "[a-zçğıöşü]+", c.lower())',
    '    tr = sum(x in TR for x in k)',
    '    tr += len(re.findall(',
    '        "[çğıöşü]", c.lower()))',
    '    en = sum(x in EN for x in k)',
    '    return "tr" if tr > en else "en"',
    '',
    'def cumle(c):',
    '    p = re.split(',
    '        r"[.!?]+(?=\\s|$)|\\n", c)',
    '    return sum(any(h.isalpha()',
    '        for h in x) for x in p)',
    '',
    'def kural(c, hedef="tr"):',
    '    return (dil(c) == hedef',
    '            and cumle(c) <= 2)',
    '',
    'print(cumle(cevap), kural(cevap))',
    'uyan = sum(kural(sor(mesajlar(',
    '    tur, dict(o, belge=BELGE,',
    '    soru=KARSI[o["id"]]))))',
    '    for o in OGELER)',
    'print(uyan / len(OGELER))',
  ],
  {
    gorev: ['oge = ', ['alan = dict', 2]],
    prompt: [['TURLER = {', turSatirlari(veri).length], 'tur = list', ['def mesajlar', 4]],
    cevap: [['def sor', 21], 'cevap = sor', 'print(cevap)'],
    puan: [...PUAN, 'print(cumle'],
    oranlar: [['uyan = sum', 5]],
    ozet: [['uyan = sum', 5]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [
    ...SDK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'alan = dict(oge, belge=BELGE,',
    '    soru=KARSI[oge["id"]])',
    'print(sor(mesajlar(tur, alan)))',
  ],
  {
    gorev: ['oge = ', ['alan = dict', 2]],
    prompt: ['TURLER = {', 'tur = list'],
    cevap: [['istemci = OpenAI(', 5], ['def sor', 10], 'print(sor'],
  },
);

export default konuTanimla({
  unite: 'prompt',
  slug: 'sistem-promptu',
  sira: 4,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/sohbet-sablonu', 'prompt/acik-talimat'],
  ilgili: ['prompt/prompt-injection', 'prompt/baglam-vermek'],
  girdiler: promptGirdileri(veri, { tur: 0, oge: 0 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
