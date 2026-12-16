import { araclarAyari, araclarBloklari, araclarVerisi, bloklarinAlti } from '@/lib/araclar-konusu.ts';
import { araclarKonusu } from '@/lib/araclar-kod.ts';
import { yaziYamasi } from '@/lib/bant-sahnesi.ts';
import { MESAJ, seritYamasi } from '@/lib/mesaj-sahnesi.ts';
import { ISTEK_SATIRLARI, kodSekmesi, SDK_SATIRLARI, type Oge } from '@/lib/prompt-konusu.ts';
import type { Dil } from '@/lib/prompt.ts';
import V from '@/lib/araclar-baglam-penceresi.json';

// Bağlam penceresi: yaklaşık dört bin tokenlık bir yönergenin başına, ortasına ya da sonuna bir bilgi cümlesi
// konur ve o bilgi sorulur. Ana ölçü, cevabın beklenen bilgiyi içermesidir. Karar kaydı 011, 2. konu.
const veri = araclarVerisi(V);
// Bilginin konduğu yer: yönergenin 24 paragrafı arasında 0, 12 ya da 24. sıra.
const YER: Readonly<Record<string, number>> = { bas: 0, orta: 12, son: 24 };
const PARCA = 25;

// Promptun ilk talimatı, aşağıda bir yönerge var cümlesi, sahnede şeridin başlığıyla anlatılır; şeride yer kalsın diye
// blok olarak çizilmez. Öteki bloklar en çok üç satırdır.
const bloklar = (tur: string, d: Dil, oge: Oge) =>
  araclarBloklari(veri, tur, d, oge)
    .slice(1)
    .map((x) => ({ ...x, enCok: Math.min(x.enCok ?? 3, 3) }));

const ayar = araclarAyari(veri, 'dogru', {
  kisaAd: { tr: ['Başta', 'Ortada', 'Sonda'], en: ['At the start', 'In the middle', 'At the end'] },
  // Belgenin tamamı bir adrese sığmaz; kendin dene düğmeleri yerine yalnızca kayıt notu görünür.
  istemFn: () => '',
  bloklarFn: bloklar,
  // Belge sahnede bir şerittir: her parça bir paragraf, kırmızı parça bilgi cümlesi.
  promptEk: (b, d) => {
    const y = bloklarinAlti(bloklar(b.tur, d, b.ogeler[d])) + 16;
    return {
      ...yaziYamasi(`serit-${d}`, MESAJ.sol, y - 6, 'seritYazi', { hiza: 'start', boy: 'kucuk', dil: d }),
      ...seritYamasi(`belge-${d}`, PARCA, YER[b.tur] ?? 0, MESAJ.sol, y, MESAJ.solGenislik, 12, d),
    };
  },
  hesapEk: (b) => ({ belgeTokenTr: veri.belgeToken?.tr ?? 0, belgeTokenEn: veri.belgeToken?.en ?? 0, yerNo: (YER[b.tur] ?? 0) + 1, parcaSayisi: PARCA }),
});

const sifirdan = kodSekmesi(
  'Python',
  [
    ...ISTEK_SATIRLARI,
    '# Örnek veriler ve yardımcı',
    '# işlevler defterde durur.',
    'YER = {"bas": 0, "orta": 12,',
    '       "son": 24}',
    '',
    'def prompt(bilgi, yer):',
    '    p = list(PARAGRAFLAR)',
    '    p.insert(YER[yer],',
    '             bilgi["cumle"])',
    '    belge = "\\n\\n".join(p)',
    '    return [{"role": "user",',
    '        "content": SABLON.format(',
    '            belge=belge,',
    '            soru=bilgi["soru"])}]',
    '',
    'bilgi = BILGILER[{oge:t}]',
    'yer = list(YER)[{tur:t}]',
    'cevap = sor(prompt(bilgi, yer))',
    '',
    'def dogru(cevap, gruplar):',
    '    c = katla(cevap)',
    '    return all(any(s in c',
    '               for s in g)',
    '               for g in gruplar)',
    '',
    'print(dogru(cevap,',
    '            bilgi["gruplar"]))',
  ],
  {
    gorev: ['bilgi = BILGILER'],
    prompt: [['def prompt', 9], 'yer = list'],
    cevap: [['def sor', 21], 'cevap = sor'],
    'puan-dogru': [['def dogru', 5], ['print(dogru', 2]],
    'puan-yanlis': [['def dogru', 5], ['print(dogru', 2]],
    oranlar: [['YER = {', 2]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [...SDK_SATIRLARI, 'bilgi = BILGILER[{oge:t}]', 'yer = list(YER)[{tur:t}]', 'print(sor(prompt(bilgi, yer)))'],
  { prompt: ['yer = list'], cevap: [['istemci = OpenAI(', 5], ['def sor', 10], 'print(sor'] },
);

export default araclarKonusu({
  slug: 'baglam-penceresi',
  sira: 2,
  onKosul: ['yapay-zeka-araclari/sohbet-asistani', 'diziler/tokenizasyon'],
  ilgili: ['yapay-zeka-araclari/belgeyle-calismak', 'prompt/baglam-vermek'],
  ayar,
  varsayilan: { tur: 1, oge: 0 },
  sifirdan,
  kutuphane,
});
