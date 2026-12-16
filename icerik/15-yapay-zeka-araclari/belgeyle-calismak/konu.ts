import { araclarAyari, araclarVerisi } from '@/lib/araclar-konusu.ts';
import { araclarKonusu } from '@/lib/araclar-kod.ts';
import { yaziYamasi } from '@/lib/bant-sahnesi.ts';
import { sabitSayi } from '@/lib/bicim.ts';
import { cubukYamasi, MESAJ } from '@/lib/mesaj-sahnesi.ts';
import { ISTEK_SATIRLARI, kodSekmesi, SAG, SDK_SATIRLARI } from '@/lib/prompt-konusu.ts';
import type { Dil } from '@/lib/prompt.ts';
import V from '@/lib/araclar-belgeyle-calismak.json';

// Belgeyle çalışmak ve RAG: kurgusal bir yazılımın 40 yardım makalesinde soru önce aranır, bulunan ilk üç makale
// prompta konur. Arama iki türlüdür: kelime araması BM25 puanıyla, gömme araması kosinüs benzerliğiyle. Ana ölçü
// cevabın doğruluğu; doğru makalenin ilk üçte bulunması ayrıca sayılır. Karar kaydı 011, 3. konu.
const veri = araclarVerisi(V);
const ADET = 5;

// Aramanın ilk beş makalesi sağ sütunda: çubuk boyu en yüksek puana göre, doğru makale kırmızı.
function aramaYamasi(tur: string, d: Dil, soru: string, makale: string) {
  const liste = veri.arama?.[tur === 'kelime' ? 'kelime' : 'gomme'][d][soru] ?? [];
  const en = Math.max(1e-9, ...liste.map(([, p]) => p));
  // Makalenin kimliği ve başlığı; uzun başlık çubuğun genişliğini aşmasın diye kısaltılır.
  const baslik = (k: string) => {
    const m = `${k} ${veri.arama?.basliklar[d][k] ?? ''}`;
    return m.length > 32 ? `${m.slice(0, 31).trimEnd()}…` : m;
  };
  return cubukYamasi(
    `arama-${d}`,
    liste.slice(0, ADET).map(([k, p]) => ({ metinTr: baslik(k), metinEn: baslik(k), deger: p / en, yaziTr: sabitSayi(p, 2, 'tr'), yaziEn: sabitSayi(p, 2, 'en') })),
    liste.findIndex(([k]) => k === makale),
    MESAJ.sag,
    MESAJ.ust + 4,
    MESAJ.sagGenislik,
    10,
  );
}

// Aramanın doğru makaleyi ilk üçte bulma oranı, yüzde. Arama kayıttan bağımsızdır; bütün sorular sayılır.
function bulmaOrani(tur: string, d: Dil): number {
  const o = veri.ogeler[d];
  return (100 * o.filter((x) => ((x['bulunan'] as Record<string, string[]>)[tur] ?? []).includes(x['makale'] as string)).length) / o.length;
}

const ayar = araclarAyari(veri, 'dogru', {
  kisaAd: { tr: ['Kelime araması', 'Gömme araması'], en: ['Keyword search', 'Embedding search'] },
  oncekiAdimlar: () => [
    {
      id: 'arama',
      sure: 1400,
      sahne: (b, prompt) => ({
        ...prompt,
        ...yaziYamasi('sag', SAG.x, SAG.baslikY, 'baslikArama', { hiza: 'start', boy: 'kucuk' }),
        ...Object.fromEntries(
          (['tr', 'en'] as const).flatMap((d) =>
            Object.entries(aramaYamasi(b.tur, d, b.ogeler[d].id, b.ogeler[d]['makale'] as string)).map(([k, x]) => [k, { ...(x as object), dil: d }]),
          ),
        ),
      }),
    },
  ],
  hesapEk: (b) => ({
    bulma0Tr: bulmaOrani('kelime', 'tr'),
    bulma1Tr: bulmaOrani('gomme', 'tr'),
    bulma0En: bulmaOrani('kelime', 'en'),
    bulma1En: bulmaOrani('gomme', 'en'),
    makaleSayisi: 40,
    bulunduTr: Number(((b.ogeler.tr['bulunan'] as Record<string, string[]>)[b.tur] ?? []).includes(b.ogeler.tr['makale'] as string)),
    bulunduEn: Number(((b.ogeler.en['bulunan'] as Record<string, string[]>)[b.tur] ?? []).includes(b.ogeler.en['makale'] as string)),
  }),
});

const sifirdan = kodSekmesi(
  'Python',
  [
    'import math, re',
    ...ISTEK_SATIRLARI,
    '# Örnek veriler ve yardımcı',
    '# işlevler defterde durur.',
    'def kelimeler(m):',
    '    return re.findall("[a-z0-9]+",',
    '                      katla(m))',
    '',
    'def bm25(soru, k1=1.2, b=0.75):',
    '    p = [kelimeler(m["metin"])',
    '         for m in MAKALELER]',
    '    ort = sum(map(len, p)) / len(p)',
    '    n = len(p)',
    '    puan = []',
    '    for m in p:',
    '        s = 0',
    '        for w in kelimeler(soru):',
    '            tf = m.count(w)',
    '            if not tf:',
    '                continue',
    '            df = sum(w in x',
    '                     for x in p)',
    '            idf = math.log(1 + (n - df',
    '                + 0.5) / (df + 0.5))',
    '            s += (idf * tf * (k1 + 1)',
    '                / (tf + k1 * (1 - b',
    '                + b * len(m) / ort)))',
    '        puan.append(s)',
    '    return puan',
    '',
    'def kosinus(a, b):',
    '    ab = sum(x * y for x, y',
    '             in zip(a, b))',
    '    return ab / math.sqrt(',
    '        sum(x * x for x in a)',
    '        * sum(y * y for y in b))',
    '',
    'def ara(soru, tur, adet=3):',
    '    if tur == "kelime":',
    '        p = bm25(soru["soru"])',
    '    else:',
    '        q = GOMMELER[soru["id"]]',
    '        p = [kosinus(m["gomme"], q)',
    '             for m in MAKALELER]',
    '    sira = sorted(range(len(p)),',
    '                  key=lambda i: -p[i])',
    '    return [MAKALELER[i]',
    '            for i in sira[:adet]]',
    '',
    'soru = SORULAR[{oge:t}]',
    'tur = ["kelime", "gomme"][{tur:t}]',
    'bulunan = ara(soru, tur)',
    'metin = "\\n\\n".join(m["metin"]',
    '                     for m in bulunan)',
    'cevap = sor([{"role": "user",',
    '    "content": SABLON.format(',
    '        makaleler=metin,',
    '        soru=soru["soru"])}])',
    'print(cevap)',
  ],
  {
    gorev: ['soru = SORULAR'],
    arama: [['def bm25', 21], ['def kosinus', 6], ['def ara', 11], 'bulunan = ara'],
    prompt: [['metin = ', 2], ['cevap = sor', 4]],
    cevap: [['def sor', 21], ['cevap = sor', 5]],
    oranlar: ['tur = ['],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [...SDK_SATIRLARI, 'soru = SORULAR[{oge:t}]', 'tur = ["kelime", "gomme"][{tur:t}]', 'bulunan = ara(soru, tur)', 'print(sor(mesajlar(bulunan, soru)))'],
  { arama: ['bulunan = ara'], cevap: [['istemci = OpenAI(', 5], ['def sor', 10], 'print(sor'] },
);

export default araclarKonusu({
  slug: 'belgeyle-calismak',
  sira: 3,
  onKosul: ['yapay-zeka-araclari/baglam-penceresi', 'diziler/kelime-gommeleri'],
  ilgili: ['prompt/baglam-vermek', 'yapay-zeka-araclari/ciktiyi-dogrulamak'],
  ayar,
  varsayilan: { tur: 1, oge: 0 },
  sifirdan,
  kutuphane,
});
