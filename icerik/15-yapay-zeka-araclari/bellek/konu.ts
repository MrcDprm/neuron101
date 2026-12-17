import { araclarAyari, araclarVerisi } from '@/lib/araclar-konusu.ts';
import { araclarKonusu } from '@/lib/araclar-kod.ts';
import { ISTEK_SATIRLARI, kodSekmesi, SDK_SATIRLARI } from '@/lib/prompt-konusu.ts';
import V from '@/lib/araclar-bellek.json';

// Projeler, talimatlar ve bellek: model bir sohbetten kullanıcı hakkında kalıcı bir not çıkarır, not yeni bir
// sohbetin sistem promptuna eklenir. Not türünde ölçü notta bulunan bilgilerin oranı; notlu ve notsuz sohbette
// cevabın kullanıcıya özgü bilgiyi kullanıp kullanmadığı. Karar kaydı 011, 4. konu.
const veri = araclarVerisi(V);

const ayar = araclarAyari(veri, 'puan', {
  kisaAd: { tr: ['Not', 'Notlu sohbet', 'Notsuz sohbet'], en: ['Note', 'With the note', 'Without the note'] },
  hesapEk: (b) => ({ bilgiSayisi: (b.ogeler.tr['bilgiler'] as unknown[]).length }),
});

const sifirdan = kodSekmesi(
  'Python',
  [
    ...ISTEK_SATIRLARI,
    '# Örnek veriler defterde durur.',
    'sohbet = SOHBETLER[{oge:t}]',
    'metin = "\\n".join(',
    '    f"{m[\'rol\']}: {m[\'metin\']}"',
    '    for m in sohbet["mesajlar"])',
    '',
    '# 1. Sohbetten bellek notu',
    'not_ = sor([',
    '    {"role": "system",',
    '     "content": SABLONLAR["not"]},',
    '    {"role": "user", "content":',
    '     "Sohbet:\\n" + metin}])',
    '',
    '# 2. Yeni sohbet, not sistemde',
    'sistem = ("Kullanıcı hakkında"',
    '          " bildiklerin:\\n" + not_)',
    'cevap = sor([',
    '    {"role": "system",',
    '     "content": sistem},',
    '    {"role": "user", "content":',
    '     sohbet["yeni_soru"]}])',
    'print(cevap)',
  ],
  {
    gorev: ['sohbet = SOHBETLER', ['metin = ', 3]],
    prompt: [['# 1.', 6], ['# 2.', 8]],
    cevap: [['def sor', 21], 'not_ = sor', 'cevap = sor'],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [...SDK_SATIRLARI, 'sohbet = SOHBETLER[{oge:t}]', 'not_ = sor(not_mesajlari(sohbet))', 'print(sor(notlu(not_, sohbet)))'],
  { cevap: [['istemci = OpenAI(', 5], ['def sor', 10], 'not_ = sor', 'print(sor'] },
);

export default araclarKonusu({
  slug: 'bellek',
  sira: 4,
  onKosul: ['yapay-zeka-araclari/sohbet-asistani', 'prompt/sistem-promptu'],
  ilgili: ['yapay-zeka-araclari/baglam-penceresi', 'yapay-zeka-araclari/gizlilik'],
  ayar,
  varsayilan: { tur: 1, oge: 0 },
  sifirdan,
  kutuphane,
});
