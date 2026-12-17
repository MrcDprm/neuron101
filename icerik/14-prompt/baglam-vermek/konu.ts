import { konuTanimla } from '@/lib/konu.ts';
import { belgeHesabi, belgePuanAdimi, belgeVurgusu } from '@/lib/prompt-belge.ts';
import {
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
import V from '@/lib/prompt-baglam-vermek.json';

// Bağlam vermek: kurgusal bir dükkanın soruları önce yalnızca soruyla, sonra dükkanın belgesi prompta konarak sorulur.
// Ana ölçü, cevabı belgede olan sorularda beklenen sayının cevapta geçmesidir. Cevabı belgede olmayan sorularda
// belgede geçmeyen bir sayı söyleyen cevap uydurmadır; bu oran metinde sayı olarak verilir. Karar kaydı 010, bölüm 3.
const veri = veriOku(V);

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'dogru',
  kisaAd: { tr: ['Belge yok', 'Belge promptta'], en: ['No document', 'Document in prompt'] },
  vurgu: belgeVurgusu(veri),
  puanAdimi: (_, b) => belgePuanAdimi(b),
  hesapEk: (b) => belgeHesabi(b, ['uydurma']),
};

const PUAN: readonly (readonly [string, number])[] = [['def sayilar', 3]];
const sifirdan = kodSekmesi(
  'Python',
  [
    'import re',
    ...ISTEK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    '# OGELER ve BELGE defterde durur.',
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'alan = dict(oge, belge=BELGE)',
    'cevap = sor(mesajlar(tur, alan))',
    'print(cevap)',
    '',
    '# Defterdeki sürüm 1.200 ve 2,5',
    '# gibi yazımları da okur.',
    'def sayilar(m):',
    '    return [int(x) for x in',
    '            re.findall("[0-9]+", m)]',
    '',
    'def dogru(c, oge):',
    '    b = int(oge["cevap"])',
    '    return b in sayilar(c)',
    '',
    'def uydurma(c):',
    '    b = sayilar(BELGE)',
    '    return any(x not in b',
    '               for x in sayilar(c))',
    '',
    'if oge["cevap"] is None:',
    '    print(uydurma(cevap))',
    'else:',
    '    print(dogru(cevap, oge))',
    '',
    'var = [o for o in OGELER',
    '       if o["cevap"] is not None]',
    'puan = [dogru(sor(mesajlar(',
    '    tur, dict(o, belge=BELGE))), o)',
    '    for o in var]',
    'print(sum(puan) / len(puan))',
  ],
  {
    gorev: ['oge = ', 'alan = dict'],
    prompt: [['TURLER = {', turSatirlari(veri).length], 'tur = list', ['def mesajlar', 4]],
    cevap: [['def sor', 21], 'cevap = sor', 'print(cevap)'],
    'puan-belgede': [...PUAN, ['def dogru', 3], ['else:', 2]],
    'puan-yok': [...PUAN, ['def uydurma', 4], ['if oge', 2]],
    oranlar: [['var = ', 6]],
    ozet: [['var = ', 6]],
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
    'alan = dict(oge, belge=BELGE)',
    'print(sor(mesajlar(tur, alan)))',
  ],
  {
    gorev: ['oge = ', 'alan = dict'],
    prompt: ['TURLER = {', 'tur = list'],
    cevap: [['istemci = OpenAI(', 5], ['def sor', 10], 'print(sor'],
  },
);

export default konuTanimla({
  unite: 'prompt',
  slug: 'baglam-vermek',
  sira: 3,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/acik-talimat'],
  ilgili: ['prompt/halusinasyon', 'prompt/sistem-promptu'],
  girdiler: promptGirdileri(veri, { tur: 0, oge: 4 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
