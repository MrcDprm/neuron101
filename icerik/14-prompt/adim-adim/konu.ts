import type { StatePatch } from '@root101/cekirdek';
import { METIN, type Vurgu } from '@/components/sahneler/MesajSahnesi.tsx';
import { yaziYamasi } from '@/lib/bant-sahnesi.ts';
import { konuTanimla } from '@/lib/konu.ts';
import { blokYuksekligi, cevapYamasi, MESAJ } from '@/lib/mesaj-sahnesi.ts';
import { sayilar, sonSayi, type Dil } from '@/lib/prompt.ts';
import {
  cevapMetni,
  cevapOf,
  ISTEK_SATIRLARI,
  kodSekmesi,
  MESAJ_SATIRLARI,
  MODEL_ADI,
  promptDefterSonucu,
  promptGirdileri,
  promptUret,
  SDK_SATIRLARI,
  turSatirlari,
  veriOku,
  type Baglam,
  type Oge,
  type PromptKonusuAyari,
} from '@/lib/prompt-konusu.ts';
import V from '@/lib/prompt-adim-adim.json';

// Adım adım düşünme: aynı sözel problemler üç türde sorulur. Az akıl yürütme ile çok akıl yürütmenin promptu
// aynıdır, fark isteğin reasoning_effort alanındadır; üçüncü tür az akıl yürütmeye klasik adım adım düşün
// talimatını ekler. Ölçü, cevabın son satırındaki son sayının doğru cevapla aynı olmasıdır. Çıkış tokenı
// akıl yürütmeyi de sayar; konu doğruluk ile token arasındaki takası anlatır. Karar kaydı 010, bölüm 3.
const veri = veriOku(V);
const DILLER = ['tr', 'en'] as const;
const BUYUK = veri.modeller[0]!;

const KAYIT_YOK: Readonly<Record<Dil, string>> = { tr: 'Bu isteğin kaydı henüz yok.', en: 'This request has not been recorded yet.' };
const AKIL_YOK: Readonly<Record<Dil, string>> = { tr: 'Bu kayıtta akıl yürütme metni yok.', en: 'This record has no reasoning text.' };
const AKIL_ADI: Readonly<Record<Dil, string>> = { tr: 'Akıl yürütme', en: 'Reasoning' };

// Puanlamanın okuduğu sayının cevaptaki yazılışı: sayı geçen son satırın son sayısı. sonSayi ile aynı kural.
function sonSayiYazisi(c: string): string | null {
  const satir = c.split('\n').filter((s) => sayilar(s).length > 0).at(-1);
  return satir ? ([...satir.matchAll(/[0-9]+(?:[.,][0-9]+)*/g)].at(-1)?.[0] ?? null) : null;
}

// Cevapta okunan sayı doğruysa toprak tonunda, yanlışsa kırmızı.
function vurgu(cevap: string, oge: Oge): Vurgu[] {
  const yazi = sonSayiYazisi(cevap);
  return yazi ? [{ metin: yazi, tur: sonSayi(cevap) === oge.cevap ? 'dogru' : 'yanlis' }] : [];
}

// Akıl yürütme adımı: sağ sütunun üstünde modelin cevaptan önce yazdığı metnin başı, altında üç satıra
// kısaltılmış cevap. Akıl yürütme kutusu cevaba kalan yerin tamamını kullanır.
function akilSahnesi({ v, tur, ogeler }: Baglam, temel: StatePatch): StatePatch {
  const sahne: StatePatch = Object.fromEntries(Object.entries(temel).filter(([id]) => !id.startsWith('cevap-')));
  for (const d of DILLER) {
    const c = cevapOf(v, BUYUK, tur, d, ogeler[d].id);
    const cevapYazisi = cevapMetni(c, d);
    const akilMetni = c ? c.a || AKIL_YOK[d] : KAYIT_YOK[d];
    const modelAdi = MODEL_ADI[d][BUYUK] ?? BUYUK;
    const cevapH = blokYuksekligi({ baslik: modelAdi, metin: cevapYazisi, enCok: 3 }, MESAJ.sagGenislik);
    const yer = MESAJ.alt - MESAJ.ust - MESAJ.aralik - cevapH;
    const enCok = Math.max(1, Math.floor((yer - 2 * METIN.pay) / METIN.satir));
    const akilH = blokYuksekligi({ baslik: AKIL_ADI[d], metin: akilMetni, enCok }, MESAJ.sagGenislik);
    Object.assign(
      sahne,
      cevapYamasi('akil', d, AKIL_ADI[d], akilMetni, { enCok }),
      cevapYamasi('model', d, modelAdi, cevapYazisi, { y: MESAJ.ust + akilH + MESAJ.aralik, enCok: 3, vurgular: c ? vurgu(c.c, ogeler[d]) : [] }),
    );
  }
  return { ...sahne, ...yaziYamasi('sag', MESAJ.sag, 22, 'baslikAkil', { hiza: 'start', boy: 'kucuk' }) };
}

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'dogru',
  kisaAd: { tr: ['Az akıl yürütme', 'Az, adım adım', 'Çok akıl yürütme'], en: ['Low reasoning', 'Low, step by step', 'High reasoning'] },
  vurgu: (c, o) => vurgu(c, o),
  puanAdimi: (o) => ('dogru' in o ? (o['dogru'] ? 'puan-dogru' : 'puan-yanlis') : 'puan-kayitsiz'),
  ekAdimlar: () => [{ id: 'akil', sure: 1400, sahne: akilSahnesi }],
  hesapEk: ({ v, tur, ogeler }) => {
    const sonuc: Record<string, number> = { beklenen: Number(ogeler.tr.cevap ?? 0) };
    const kucuk = v.modeller[1];
    for (const [d, s] of [['tr', 'Tr'], ['en', 'En']] as const) {
      sonuc[`tokenK${s}`] = kucuk ? (cevapOf(v, kucuk, tur, d, ogeler[d].id)?.k ?? 0) : 0;
    }
    return sonuc;
  },
};

const EFOR: readonly string[] = ['EFOR = {"dusuk": "low",', '        "dusuk-adim": "low",', '        "yuksek": "high"}'];
const SON_SAYI: readonly string[] = [
  'def son_sayi(c):',
  '    s = [x for x in c.splitlines()',
  '         if re.search(r"\\d", x)]',
  '    if not s:',
  '        return None',
  '    n = re.findall(r"\\d+", s[-1])',
  '    return int(n[-1])',
];

const PUAN: readonly (readonly [string, number])[] = [['def son_sayi', SON_SAYI.length]];
const sifirdan = kodSekmesi(
  'Python',
  [
    ...ISTEK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    '# Akıl yürütme düzeyi promptta',
    '# değil, isteğin bir alanında.',
    ...EFOR,
    '',
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'cevap = sor(mesajlar(tur, oge),',
    '            efor=EFOR[tur])',
    'print(cevap)',
    '',
    'import re',
    '',
    ...SON_SAYI,
    '',
    'print(son_sayi(cevap)',
    '      == oge["cevap"])',
    'dogru = sum(son_sayi(sor(mesajlar(',
    '    tur, o), efor=EFOR[tur]))',
    '    == o["cevap"] for o in OGELER)',
    'print(dogru / len(OGELER))',
  ],
  {
    gorev: ['oge = '],
    prompt: [['TURLER = {', turSatirlari(veri).length], 'tur = list', ['EFOR = {', 3], '        "reasoning_effort"'],
    cevap: [['def sor', 21], ['cevap = sor', 2], 'print(cevap)'],
    'puan-dogru': [...PUAN, ['print(son_sayi', 2]],
    'puan-yanlis': [...PUAN, ['print(son_sayi', 2]],
    'puan-kayitsiz': [...PUAN, ['print(son_sayi', 2]],
    akil: ['    m = c["choices"]', '    return m["content"]'],
    oranlar: [['dogru = sum', 4]],
    model: ['            "openai/gpt-oss'],
    ozet: [['EFOR = {', 3], ['dogru = sum', 4]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [
    ...SDK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    ...EFOR,
    '',
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'print(sor(mesajlar(tur, oge),',
    '          efor=EFOR[tur]))',
  ],
  {
    gorev: ['oge = '],
    prompt: ['TURLER = {', 'tur = list', ['EFOR = {', 3], '        reasoning_effort'],
    cevap: [['istemci = OpenAI(', 5], ['def sor', 10], ['print(sor', 2]],
  },
);

export default konuTanimla({
  unite: 'prompt',
  slug: 'adim-adim',
  sira: 7,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/acik-talimat'],
  ilgili: ['prompt/ornekleme', 'prompt/prompt-zinciri'],
  girdiler: promptGirdileri(veri, { tur: 1, oge: 0 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
