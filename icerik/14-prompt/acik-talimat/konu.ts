import { konuTanimla } from '@/lib/konu.ts';
import { maddeBicimi } from '@/lib/prompt.ts';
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
import V from '@/lib/prompt-acik-talimat.json';

// Açık talimat: aynı e-postalar iki promptla özetlenir. Belirsiz prompt yalnızca özetle der; açık prompt okuyucuyu,
// madde sayısını, madde biçimini ve uzunluğu söyler. Ölçü, cevabın istenen biçime uyup uymadığıdır: tam 3 madde,
// her biri tire ve boşlukla başlar ve en çok 15 kelime. Belirsiz prompta da aynı ölçü uygulanır; model ne
// isteneceğini bilmediği için başka bir biçim seçer. Karar kaydı 010, bölüm 3.
const veri = veriOku(V);

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'bicim',
  kisaAd: { tr: ['Belirsiz', 'Açık talimat'], en: ['Vague', 'Clear instructions'] },
  puanAdimi: (o) => (o['bicim'] ? 'puan-uyar' : 'puan-uymaz'),
  hesapEk: ({ v, tur, ogeler }) => {
    const sonuc: Record<string, number> = {};
    for (const [d, s] of [['tr', 'Tr'], ['en', 'En']] as const) {
      const c = cevapOf(v, 'buyuk', tur, d, ogeler[d].id)?.c ?? '';
      const m = maddeBicimi(c);
      sonuc[`madde${s}`] = m.maddeSayisi;
      sonuc[`enUzun${s}`] = m.enUzun;
      sonuc[`satir${s}`] = c.split('\n').filter((x) => x.trim()).length;
    }
    return sonuc;
  },
};

const PUAN: readonly (readonly [string, number])[] = [['def bicim', 11]];
const sifirdan = kodSekmesi(
  'Python',
  [
    ...ISTEK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'cevap = sor(mesajlar(tur, oge))',
    'print(cevap)',
    '',
    'def bicim(c, madde=3, kelime=15):',
    '    s = [x.strip() for x in',
    '         c.splitlines() if x.strip()]',
    '    m = [x for x in s',
    '         if x.startswith("- ")]',
    '    n = [len(x[2:].split())',
    '         for x in m]',
    '    return (len(s) == madde',
    '            and len(m) == madde',
    '            and max(n, default=0)',
    '                <= kelime)',
    '',
    'print(bicim(cevap))',
    'uyan = sum(bicim(sor(mesajlar(',
    '    tur, o))) for o in OGELER)',
    'print(uyan / len(OGELER))',
  ],
  {
    gorev: ['oge = '],
    prompt: [['TURLER = {', turSatirlari(veri).length], 'tur = list', ['def mesajlar', 4]],
    cevap: [['def sor', 21], 'cevap = sor', 'print(cevap)'],
    'puan-uyar': [...PUAN, 'print(bicim'],
    'puan-uymaz': [...PUAN, 'print(bicim'],
    oranlar: [['uyan = sum', 3]],
    ozet: [['uyan = sum', 3]],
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
  slug: 'acik-talimat',
  sira: 2,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/sohbet-sablonu'],
  ilgili: ['prompt/cikti-bicimi', 'prompt/sistem-promptu'],
  girdiler: promptGirdileri(veri, { tur: 1, oge: 0 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
