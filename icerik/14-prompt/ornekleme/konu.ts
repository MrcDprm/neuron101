import type { StatePatch } from '@root101/cekirdek';
import { ORAN_YUKSEKLIGI, type Vurgu } from '@/components/sahneler/MesajSahnesi.tsx';
import { yaziYamasi } from '@/lib/bant-sahnesi.ts';
import { konuTanimla } from '@/lib/konu.ts';
import { blokYuksekligi, cevapYamasi, MESAJ, oranYamasi } from '@/lib/mesaj-sahnesi.ts';
import { cogunluk, sayilar, sonSayi, type Dil } from '@/lib/prompt.ts';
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
  type Baglam,
  type Cevap,
  type Oge,
  type PromptKonusuAyari,
  type PromptVerisi,
} from '@/lib/prompt-konusu.ts';
import V from '@/lib/prompt-ornekleme.json';

// Aynı prompt, farklı cevap: on sözel problem üç sıcaklıkta beşer kez sorulur. Ana ölçü tek cevabın doğruluğudur,
// bütün tekrarların ortalaması; sahnenin varsayılan cevabı ilk tekrardır. Ek adımlar beş tekrarın son sayılarını
// ve beşin çoğunluk oyunu gösterir; çoğunluk oyunun doğruluğu özet betiğinin oranlarında cogunluk ölçüsü olarak
// durur. Karar kaydı 010, bölüm 3.
const veri = veriOku(V);
const DILLER = ['tr', 'en'] as const;
const BUYUK = veri.modeller[0]!;
const TEKRAR = Number(veri.turler[0]!.ayar['tekrar'] ?? 1);

const KAYIT_YOK: Readonly<Record<Dil, string>> = { tr: 'kaydı henüz yok', en: 'not recorded yet' };
const SAYI_YOK: Readonly<Record<Dil, string>> = { tr: 'sayı yok', en: 'no number' };
const TEKRAR_ADI: Readonly<Record<Dil, string>> = { tr: 'Tekrar', en: 'Run' };
const COGUNLUK_ADI: Readonly<Record<Dil, string>> = { tr: 'Çoğunluk', en: 'Majority' };
// Çoğunluk adımındaki iki sıranın adları: sıcaklığın arkasına yazılır.
const SIRA_ADI: Readonly<Record<Dil, readonly [string, string]>> = { tr: ['tek cevap', 'çoğunluk'], en: ['single answer', 'majority vote'] };
const SICAKLIK: Readonly<Record<Dil, readonly string[]>> = { tr: ['0', '0,7', '1,5'], en: ['0', '0.7', '1.5'] };

// Puanlamanın okuduğu sayının cevaptaki yazılışı: sayı geçen son satırın son sayısı. sonSayi ile aynı kural.
function sonSayiYazisi(c: string): string | null {
  const satir = c.split('\n').filter((s) => sayilar(s).length > 0).at(-1);
  return satir ? ([...satir.matchAll(/[0-9]+(?:[.,][0-9]+)*/g)].at(-1)?.[0] ?? null) : null;
}

function vurgu(cevap: string, oge: Oge): Vurgu[] {
  const yazi = sonSayiYazisi(cevap);
  return yazi ? [{ metin: yazi, tur: sonSayi(cevap) === oge.cevap ? 'dogru' : 'yanlis' }] : [];
}

const sayiYazisi = (n: number, d: Dil) => (d === 'tr' ? String(n).replace('.', ',') : String(n));

// Bir örneğin bütün tekrarları, kaydı olmayanlar null.
const tekrarlar = (v: PromptVerisi, tur: string, d: Dil, oge: string): (Cevap | null)[] =>
  Array.from({ length: TEKRAR }, (_, k) => cevapOf(v, BUYUK, tur, d, oge, k));

// Kayıtlı tekrarların sayıları ve çoğunluk oyu; hesap ve sahne aynı sayıları kullanır.
function tekrarOzeti(v: PromptVerisi, tur: string, d: Dil, oge: Oge) {
  const kayitli = tekrarlar(v, tur, d, oge.id).filter((c): c is Cevap => c !== null);
  const sonlar = kayitli.map((c) => sonSayi(c.c));
  return {
    kayitli: kayitli.length,
    dogru: sonlar.filter((s) => s === oge.cevap).length,
    farkli: new Set(sonlar.filter((s) => s !== null)).size,
    oy: kayitli.length ? cogunluk(sonlar) : undefined,
  };
}

// Sağ sütunda beş tekrarın her biri bir kutu: kutuda cevabın kendisi değil, kodun okuduğu son sayı var. En altta
// beşin çoğunluk oyu. Cevap kutusu ve puan yazıları kalkar; soldaki prompt kalır.
function tekrarSahnesi({ v, tur, ogeler }: Baglam, temel: StatePatch): StatePatch {
  const sahne: StatePatch = Object.fromEntries(Object.entries(temel).filter(([id]) => !id.startsWith('cevap-')));
  for (const d of DILLER) {
    const oge = ogeler[d];
    const kutular: { ad: string; baslik: string; metin: string; vurgular: Vurgu[] }[] = tekrarlar(v, tur, d, oge.id).map((c, k) => {
      const s = c ? sonSayi(c.c) : null;
      const metin = !c ? KAYIT_YOK[d] : s === null ? SAYI_YOK[d] : sayiYazisi(s, d);
      return { ad: `tekrar${k}`, baslik: `${TEKRAR_ADI[d]} ${k + 1}`, metin, vurgular: c ? [{ metin, tur: s === oge.cevap ? 'dogru' : 'yanlis' }] : [] };
    });
    const { oy } = tekrarOzeti(v, tur, d, oge);
    const oyMetni = oy === undefined ? KAYIT_YOK[d] : oy === null ? SAYI_YOK[d] : sayiYazisi(oy, d);
    kutular.push({ ad: 'cogunluk', baslik: COGUNLUK_ADI[d], metin: oyMetni, vurgular: oy === undefined ? [] : [{ metin: oyMetni, tur: oy === oge.cevap ? 'dogru' : 'yanlis' }] });
    let y = MESAJ.ust;
    for (const k of kutular) {
      Object.assign(sahne, cevapYamasi(k.ad, d, k.baslik, k.metin, { y, enCok: 1, vurgular: k.vurgular }));
      y += blokYuksekligi({ baslik: k.baslik, metin: k.metin, enCok: 1 }, MESAJ.sagGenislik) + MESAJ.aralik;
    }
  }
  return { ...sahne, ...yaziYamasi('sag', MESAJ.sag, 22, 'baslikTekrar', { hiza: 'start', boy: 'kucuk' }) };
}

// Çoğunluk adımı: tekrarların yanında altta iki sıra oran; üstte tek cevabın, altta beşin çoğunluk oyunun
// doğruluğu, üç sıcaklıkta. Seçili sıcaklık iki sırada da kırmızıdır.
function cogunlukSahnesi(b: Baglam, temel: StatePatch): StatePatch {
  const { v, secim } = b;
  const oran = (i: number, d: Dil, olcu: string) => (v.oranlar[`${BUYUK}/${v.turler[i]!.ad}/${d}`]?.[olcu] ?? 0) as number;
  const sira = (j: 0 | 1, olcu: string) =>
    v.turler.map((_, i) => ({
      metinTr: `${SICAKLIK.tr[i] ?? i} · ${SIRA_ADI.tr[j]}`,
      metinEn: `${SICAKLIK.en[i] ?? i} · ${SIRA_ADI.en[j]}`,
      degerTr: oran(i, 'tr', olcu),
      degerEn: oran(i, 'en', olcu),
    }));
  return {
    ...tekrarSahnesi(b, temel),
    ...oranYamasi('tek', sira(0, 'dogru'), secim.tur, MESAJ.sol, MESAJ.oranY - ORAN_YUKSEKLIGI - 10),
    ...oranYamasi('cog', sira(1, 'cogunluk'), secim.tur),
  };
}

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'dogru',
  vurgu: (c, o) => vurgu(c, o),
  puanAdimi: (o) => ('dogru' in o ? (o['dogru'] ? 'puan-dogru' : 'puan-yanlis') : 'puan-kayitsiz'),
  ekAdimlar: () => [
    { id: 'tekrarlar', sure: 1400, sahne: tekrarSahnesi },
    { id: 'cogunluk', sure: 1400, sahne: cogunlukSahnesi },
  ],
  hesapEk: ({ v, tur, ogeler }) => {
    const sonuc: Record<string, number> = { beklenen: Number(ogeler.tr.cevap ?? 0), tekrarSayisi: TEKRAR };
    for (const [d, s] of [['tr', 'Tr'], ['en', 'En']] as const) {
      v.turler.forEach((t, i) => {
        sonuc[`cog${i}${s}`] = 100 * (v.oranlar[`${BUYUK}/${t.ad}/${d}`]?.['cogunluk'] ?? 0);
      });
      const o = tekrarOzeti(v, tur, d, ogeler[d]);
      sonuc[`kayitli${s}`] = o.kayitli;
      sonuc[`dogruSayisi${s}`] = o.dogru;
      sonuc[`farkli${s}`] = o.farkli;
    }
    return sonuc;
  },
};

const SICAKLIK_SATIRLARI: readonly string[] = ['SICAKLIK = {"sicaklik-0": 0,', '            "sicaklik-07": 0.7,', '            "sicaklik-15": 1.5}'];
const SON_SAYI: readonly string[] = [
  'def son_sayi(c):',
  '    s = [x for x in c.splitlines()',
  '         if re.search(r"\\d", x)]',
  '    if not s:',
  '        return None',
  '    n = re.findall(r"\\d+", s[-1])',
  '    return int(n[-1])',
];
const COGUNLUK: readonly string[] = [
  'def cogunluk(s):',
  '    s = [x for x in s',
  '         if x is not None]',
  '    if not s:',
  '        return None',
  '    return Counter(s).most_common(',
  '        1)[0][0]',
];

const PUAN: readonly (readonly [string, number])[] = [['def son_sayi', SON_SAYI.length], ['print(sayilar[0]', 2]];
const sifirdan = kodSekmesi(
  'Python',
  [
    ...ISTEK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    '# Sıcaklık promptta değil,',
    '# isteğin bir alanında gider.',
    ...SICAKLIK_SATIRLARI,
    '',
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'cevaplar = [sor(mesajlar(tur, oge),',
    '            sicaklik=SICAKLIK[tur])',
    '            for _ in range(5)]',
    'print(cevaplar[0])',
    '',
    'import re',
    'from collections import Counter',
    '',
    ...SON_SAYI,
    '',
    'sayilar = [son_sayi(c)',
    '           for c in cevaplar]',
    'print(sayilar[0]',
    '      == oge["cevap"])',
    'print(sayilar)',
    '',
    ...COGUNLUK,
    '',
    'oy = cogunluk(sayilar)',
    'print(oy == oge["cevap"])',
  ],
  {
    gorev: ['oge = '],
    prompt: [['TURLER = {', turSatirlari(veri).length], 'tur = list', ['SICAKLIK = {', 3], '        "temperature"'],
    cevap: [['def sor', 21], ['cevaplar = [sor', 3], 'print(cevaplar[0])'],
    'puan-dogru': PUAN,
    'puan-yanlis': PUAN,
    'puan-kayitsiz': PUAN,
    tekrarlar: [['cevaplar = [sor', 3], ['sayilar = [son', 2], 'print(sayilar)'],
    cogunluk: [['def cogunluk', COGUNLUK.length], ['oy = ', 2]],
    oranlar: [['print(sayilar[0]', 2]],
    ozet: [['SICAKLIK = {', 3], ['oy = ', 2]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [
    ...SDK_SATIRLARI,
    ...turSatirlari(veri),
    '',
    ...MESAJ_SATIRLARI,
    ...SICAKLIK_SATIRLARI,
    '',
    'oge = OGELER[{oge:t}]',
    'tur = list(TURLER)[{tur:t}]',
    'for _ in range(5):',
    '    print(sor(mesajlar(tur, oge),',
    '        sicaklik=SICAKLIK[tur]))',
  ],
  {
    gorev: ['oge = '],
    prompt: ['TURLER = {', 'tur = list', ['SICAKLIK = {', 3], '        temperature'],
    cevap: [['istemci = OpenAI(', 5], ['def sor', 10], ['for _ in', 3]],
  },
);

export default konuTanimla({
  unite: 'prompt',
  slug: 'ornekleme',
  sira: 9,
  sahne: { tur: 'mesaj' },
  onKosul: ['diziler/dil-modeli', 'prompt/adim-adim'],
  ilgili: ['prompt/prompt-olcmek', 'prompt/halusinasyon'],
  girdiler: promptGirdileri(veri, { tur: 1, oge: 0 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
