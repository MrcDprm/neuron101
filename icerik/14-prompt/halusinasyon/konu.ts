import { konuTanimla } from '@/lib/konu.ts';
import { oranYamasi } from '@/lib/mesaj-sahnesi.ts';
import { belgeHesabi, belgePuanAdimi, belgeVurgusu } from '@/lib/prompt-belge.ts';
import {
  ISTEK_SATIRLARI,
  kodSekmesi,
  KOD_SATIRI,
  MESAJ_SATIRLARI,
  promptDefterSonucu,
  promptGirdileri,
  promptUret,
  SDK_SATIRLARI,
  turSatirlari,
  veriOku,
  type PromptKonusuAyari,
} from '@/lib/prompt-konusu.ts';
import V from '@/lib/prompt-halusinasyon.json';

// Halüsinasyonu azaltmak: belge her promptta var; değişen, sondaki talimattır. Yalnızca belge, bilmiyorum deme izni ve
// önce belgeden alıntı. Ana ölçü uydurmadır: cevabı belgede olmayan sorularda belgede geçmeyen bir sayı söyleyen
// cevapların oranı. İznin bedeli, cevabı belgede olan sorulardaki doğruluk, ayrı bir adımda ve sayı olarak verilir.
// Karar kaydı 010, bölüm 3.
const veri = veriOku(V);

const KISA = { tr: ['Yalnızca belge', 'İzinli', 'Önce alıntı'], en: ['Document only', 'Permission', 'Quote first'] } as const;

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'uydurma',
  kisaAd: KISA,
  vurgu: belgeVurgusu(veri),
  puanAdimi: (_, b) => belgePuanAdimi(b),
  // Bedel adımı: oran şeridi uydurma yerine doğruluğu gösterir.
  ekAdimlar: () => [
    {
      id: 'bedel',
      sahne: ({ v, secim }, temel) => {
        const [buyuk] = v.modeller;
        const dogru = (i: number, d: 'tr' | 'en') => (v.oranlar[`${buyuk}/${v.turler[i]!.ad}/${d}`]?.['dogru'] ?? 0) as number;
        return {
          ...temel,
          ...oranYamasi(
            'tur',
            v.turler.map((_, i) => ({ metinTr: KISA.tr[i]!, metinEn: KISA.en[i]!, degerTr: dogru(i, 'tr'), degerEn: dogru(i, 'en') })),
            secim.tur,
          ),
        };
      },
    },
  ],
  // pay: cevabı belgede olmayan sorularda tek bir cevabın oranda tuttuğu yer, yüzde olarak.
  hesapEk: (b) => {
    const h = belgeHesabi(b, ['dogru']);
    return { ...h, pay: 100 / Math.max(1, h['cevapsiz'] ?? 1) };
  },
};

// turSatirlari mesajın son parçasına ), ekler ve satır 38 karakteri geçebilir; o zaman ), alt satıra iner.
const TUR_SATIRLARI = turSatirlari(veri).flatMap((s) => (s.length > KOD_SATIRI && s.endsWith('),') ? [s.slice(0, -2), '        ),'] : [s]));

const PUAN: readonly (readonly [string, number])[] = [['def sayilar', 3]];
const sifirdan = kodSekmesi(
  'Python',
  [
    'import re',
    ...ISTEK_SATIRLARI,
    ...TUR_SATIRLARI,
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
    'def uydurma(c):',
    '    b = sayilar(BELGE)',
    '    return any(x not in b',
    '               for x in sayilar(c))',
    '',
    'def dogru(c, oge):',
    '    b = int(oge["cevap"])',
    '    return b in sayilar(c)',
    '',
    'if oge["cevap"] is None:',
    '    print(uydurma(cevap))',
    'else:',
    '    print(dogru(cevap, oge))',
    '',
    'yok = [o for o in OGELER',
    '       if o["cevap"] is None]',
    'puan = [uydurma(sor(mesajlar(',
    '    tur, dict(o, belge=BELGE))))',
    '    for o in yok]',
    'print(sum(puan) / len(puan))',
  ],
  {
    gorev: ['oge = ', 'alan = dict'],
    prompt: [['TURLER = {', TUR_SATIRLARI.length], 'tur = list', ['def mesajlar', 4]],
    cevap: [['def sor', 21], 'cevap = sor', 'print(cevap)'],
    'puan-belgede': [...PUAN, ['def dogru', 3], ['else:', 2]],
    'puan-yok': [...PUAN, ['def uydurma', 4], ['if oge', 2]],
    bedel: [['def dogru', 3]],
    oranlar: [['yok = ', 6]],
    ozet: [['yok = ', 6]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [
    ...SDK_SATIRLARI,
    ...TUR_SATIRLARI,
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
  slug: 'halusinasyon',
  sira: 10,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/baglam-vermek'],
  ilgili: ['prompt/prompt-olcmek', 'prompt/ornekleme'],
  girdiler: promptGirdileri(veri, { tur: 1, oge: 12 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
