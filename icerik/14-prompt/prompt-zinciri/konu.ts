import type { StatePatch } from '@root101/cekirdek';
import { yaziYamasi } from '@/lib/bant-sahnesi.ts';
import { sayi } from '@/lib/bicim.ts';
import { konuTanimla } from '@/lib/konu.ts';
import { blokYamasi, cevapYamasi, MESAJ } from '@/lib/mesaj-sahnesi.ts';
import { ALANLAR, jsonBul, sayilar, sepetToplami, sonSayi, type Dil } from '@/lib/prompt.ts';
import {
  cevapMetni,
  cevapOf,
  ISTEK_SATIRLARI,
  kodSekmesi,
  MESAJ_SATIRLARI,
  promptDefterSonucu,
  promptGirdileri,
  promptUret,
  SDK_SATIRLARI,
  sigdir,
  turSatirlari,
  veriOku,
  type Baglam,
  type PromptKonusuAyari,
} from '@/lib/prompt-konusu.ts';
import V from '@/lib/prompt-prompt-zinciri.json';

// Görevi bölmek: aynı yazışmadan son sepetin toplamı iki yolla bulunur. Tek promptta model sepeti bulur, toplar ve
// toplamı son satıra yazar; kod cevabın son sayısını okur. Zincirde modele yine tek istek gider ama model yalnızca
// sepeti satır satır JSON listesi olarak çıkarır; zincirin ikinci halkası koddur ve satır tutarlarını toplar.
// Ölçü, bulunan toplamın setteki doğru toplama eşit olup olmadığıdır. Karar kaydı 010, bölüm 3.
const veri = veriOku(V);
const DILLER: readonly Dil[] = ['tr', 'en'];
const KAYIT_YOK: Readonly<Record<Dil, string>> = { tr: 'Bu isteğin kaydı henüz yok.', en: 'This request has not been recorded yet.' };
const OKUNAMADI: Readonly<Record<Dil, string>> = {
  tr: 'Liste okunamadı, toplam yok.',
  en: 'The list could not be read, there is no total.',
};
const DOGRU_TOPLAM: Readonly<Record<Dil, string>> = { tr: 'doğru toplam', en: 'correct total' };
// Halka sahnesindeki kod bloğu: zincirin ikinci halkası, sahnenin diliyle.
const KOD_BLOGU: Readonly<Record<Dil, string>> = {
  tr: 'sepet = json.loads(cevap)\ntoplam = sum(\n  s["satir_tutari"]\n  for s in sepet)',
  en: 'basket = json.loads(answer)\ntotal = sum(\n  s["line_total"]\n  for s in basket)',
};
const HALKA_ADI: Readonly<Record<Dil, readonly [string, string, string]>> = {
  tr: ['1. halka, model', '2. halka, kod', 'Kodun toplamı'],
  en: ['Link 1, model', 'Link 2, code', 'Total from code'],
};

// Türün okuduğu toplam: tek promptta cevabın son sayısı, zincirde kodun topladığı satır tutarları.
const okunan = (tur: string, cevap: string, dil: Dil): number | null => (tur === 'zincir' ? sepetToplami(cevap, dil) : sonSayi(cevap));

// Cevabın son sayısı metinde nasıl yazıldıysa öyle; vurgu metinde aynı parçayı arar.
function sonSayiMetni(cevap: string): string | null {
  const satir = cevap.split('\n').filter((s) => sayilar(s).length > 0).at(-1);
  return satir ? ([...satir.matchAll(/[0-9]+(?:[.,][0-9]+)*/g)].at(-1)?.[0] ?? null) : null;
}

// Kodun hesabı yazı olarak: satır tutarları, toplamları ve setteki doğru toplam.
function hesapMetni(cevap: string | undefined, toplam: number, dil: Dil): { metin: string; sonuc: string | null } {
  if (cevap === undefined) return { metin: KAYIT_YOK[dil], sonuc: null };
  const t = sepetToplami(cevap, dil);
  const liste = jsonBul(cevap)?.deger;
  if (t === null || !Array.isArray(liste)) return { metin: OKUNAMADI[dil], sonuc: null };
  const terimler = liste.map((s) => {
    const x = (s as Record<string, unknown>)[ALANLAR[dil].satir_tutari];
    return sayi(typeof x === 'number' ? x : Number(String(x).trim().replace(',', '.')), dil);
  });
  const sonuc = `= ${sayi(t, dil)} TL`;
  return { metin: `${terimler.join(' + ')}\n${sonuc}\n${DOGRU_TOPLAM[dil]} ${sayi(toplam, dil)} TL`, sonuc };
}

// Zincirin halkaları: solda modelin listesi ve onu toplayan kod, sağda kodun hesabı.
function halkaSahnesi(b: Baglam): StatePatch {
  const sahne: StatePatch[] = DILLER.map((d) => {
    const oge = b.ogeler[d];
    const kayit = cevapOf(b.v, 'buyuk', b.tur, d, oge.id);
    const c = kayit?.c;
    const toplam = oge.toplam ?? 0;
    const h = hesapMetni(c, toplam, d);
    const [model, kod, sag] = HALKA_ADI[d];
    const bloklar = sigdir([
      { baslik: model, metin: cevapMetni(kayit, d), kod: true, enCok: 10 },
      { baslik: kod, metin: KOD_BLOGU[d], kod: true, enCok: 4 },
    ]);
    const dogru = h.sonuc !== null && sepetToplami(c ?? '', d) === toplam;
    return {
      ...blokYamasi('p', d, bloklar),
      ...cevapYamasi('model', d, sag, h.metin, { enCok: 8, vurgular: h.sonuc ? [{ metin: h.sonuc, tur: dogru ? 'dogru' : 'yanlis' }] : [] }),
    };
  });
  return Object.assign(
    {},
    ...sahne,
    yaziYamasi('sol', MESAJ.sol, 22, 'baslikZincir', { hiza: 'start', boy: 'kucuk' }),
    yaziYamasi('sag', MESAJ.sag, 22, 'baslikKod', { hiza: 'start', boy: 'kucuk' }),
  ) as StatePatch;
}

const ayar: PromptKonusuAyari = {
  veri,
  olcu: 'dogru',
  kisaAd: { tr: ['Tek prompt', 'Zincir'], en: ['Single prompt', 'Chain'] },
  kod: (tur) => tur === 'zincir',
  // Tek promptta okunan son sayı vurgulanır. Zincirin cevabı yalnızca listedir; toplam halka adımında görünür.
  vurgu: (cevap, oge, _dil, tur) => {
    if (tur !== 'tek') return [];
    const s = sonSayiMetni(cevap);
    return s ? [{ metin: s, tur: sonSayi(cevap) === oge.toplam ? 'dogru' : 'yanlis' }] : [];
  },
  // Adımın metni doğru ya da yanlış demez; karar her dilin kendi cevabındaki vurgudadır. Kimlik yalnızca cevabın
  // kayıtlı ve okunabilir olup olmadığını ayırır.
  puanAdimi: (_o, b, d) => {
    const c = cevapOf(b.v, 'buyuk', b.tur, d, b.ogeler[d].id);
    if (!c) return 'puan-kayitsiz';
    return okunan(b.tur, c.c, d) === null ? `${b.tur}-okunamadi` : `${b.tur}-puan`;
  },
  ekAdimlar: (b) => (b.tur === 'zincir' ? [{ id: 'halka', sure: 1300, sahne: halkaSahnesi }] : []),
  hesapEk: ({ v, tur, ogeler }) => {
    const sonuc: Record<string, number> = { puanPayi: 100 / v.ogeler.tr.length };
    for (const [d, s] of [['tr', 'Tr'], ['en', 'En']] as const) {
      const c = cevapOf(v, 'buyuk', tur, d, ogeler[d].id)?.c;
      sonuc[`toplam${s}`] = ogeler[d].toplam ?? 0;
      sonuc[`okunan${s}`] = (c === undefined ? null : okunan(tur, c, d)) ?? 0;
      v.turler.forEach((t, i) => {
        sonuc[`kayitli${i}${s}`] = v.oranlar[`buyuk/${t.ad}/${d}`]?.['n'] ?? 0;
      });
    }
    return sonuc;
  },
};

const TEK = [['def sayi', 4], ['def son_sayi', 7], ['def dogru', 6], 'print(dogru'] as const;
const ZINCIR = [['def sepet_toplami', 9], ['def dogru', 6], 'print(dogru'] as const;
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
    'import re',
    'SAYI = r"\\d+(?:[.,]\\d+)*"',
    'BINLIK = r"\\d{1,3}(?:[.,]\\d{3})+"',
    '',
    '# 2.210 binlik ayraçlı, 1,5 ondalık',
    'def sayi(s):',
    '    if re.fullmatch(BINLIK, s):',
    '        s = re.sub("[.,]", "", s)',
    '    return float(s.replace(",", "."))',
    '',
    '# Tek prompt: son satırın son sayısı',
    'def son_sayi(c):',
    '    s = [x for x in c.splitlines()',
    '         if re.search(SAYI, x)]',
    '    if not s:',
    '        return None',
    '    son = re.findall(SAYI, s[-1])',
    '    return sayi(son[-1])',
    '',
    '# Zincirin ikinci halkası: kod',
    'def sepet_toplami(c):',
    '    try:',
    '        sepet = json.loads(c)',
    '        return sum(float(',
    '            s["satir_tutari"])',
    '            for s in sepet)',
    '    except (ValueError, KeyError,',
    '            TypeError):',
    '        return None',
    '',
    'def dogru(c, oge, tur):',
    '    if tur == "zincir":',
    '        t = sepet_toplami(c)',
    '    else:',
    '        t = son_sayi(c)',
    '    return t == oge["toplam"]',
    '',
    'print(dogru(cevap, oge, tur))',
    'd = sum(dogru(sor(mesajlar(',
    '    tur, o)), o, tur)',
    '    for o in OGELER)',
    'print(d / len(OGELER))',
  ],
  {
    gorev: ['oge = '],
    prompt: [['TURLER = {', turSatirlari(veri).length], 'tur = list', ['def mesajlar', 4]],
    cevap: [['def sor', 21], 'cevap = sor', 'print(cevap)'],
    'tek-puan': [...TEK],
    'tek-okunamadi': [...TEK],
    'zincir-puan': [...ZINCIR],
    'zincir-okunamadi': [...ZINCIR],
    'puan-kayitsiz': ['cevap = sor', 'print(cevap)'],
    halka: [['def sepet_toplami', 9]],
    oranlar: [['d = sum', 4]],
    ozet: [['d = sum', 4]],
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
  slug: 'prompt-zinciri',
  sira: 8,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/cikti-bicimi'],
  ilgili: ['prompt/adim-adim', 'prompt/prompt-olcmek'],
  girdiler: promptGirdileri(veri, { tur: 1, oge: 0 }),
  uret: (g) => promptUret(ayar, g),
  kod: { sifirdan, kutuphane },
  defter: { hesapla: (g) => promptDefterSonucu(ayar, g) },
});
