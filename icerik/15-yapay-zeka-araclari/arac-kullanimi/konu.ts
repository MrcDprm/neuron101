import { araclarAyari, araclarVerisi, izAdimi } from '@/lib/araclar-konusu.ts';
import { ARACLI_ISTEK, araclarKonusu, DONGU, SDK_ARACLI } from '@/lib/araclar-kod.ts';
import { kodSekmesi } from '@/lib/prompt-konusu.ts';
import V from '@/lib/araclar-arac-kullanimi.json';

// Araç kullanımı: model cevap yerine bir fonksiyon çağrısı yazar; kod fonksiyonu çalıştırır, sonucu modele geri
// verir. Dükkanın dört aracı ve on beş tek araçlık istek. Ana ölçü ilk çağrının doğru araç ve doğru argümanlarla
// yapılması; iki modelde. Karar kaydı 011, 5. konu.
const veri = araclarVerisi(V);
const yuzde = (m: string, d: 'tr' | 'en', ad: string) => veri.oranlar[`${m}/dongu/${d}`]?.[ad] ?? 0;

const ayar = araclarAyari(veri, 'dogru', {
  oncekiAdimlar: () => [izAdimi(veri, 'buyuk')],
  // Tek tür vardır; şeritte iki ölçü yan yana: doğru araç ve doğru argümanlar.
  oranOgeleri: (m) => ({
    ogeler: [
      { metinTr: 'Doğru araç', metinEn: 'Right tool', degerTr: yuzde(m, 'tr', 'arac'), degerEn: yuzde(m, 'en', 'arac') },
      { metinTr: 'Doğru argümanlar', metinEn: 'Right arguments', degerTr: yuzde(m, 'tr', 'dogru'), degerEn: yuzde(m, 'en', 'dogru') },
    ],
    vurgu: 1,
  }),
  hesapEk: () => ({
    aracTr: 100 * yuzde('buyuk', 'tr', 'arac'),
    aracEn: 100 * yuzde('buyuk', 'en', 'arac'),
    aracKTr: 100 * yuzde('kucuk', 'tr', 'arac'),
    aracKEn: 100 * yuzde('kucuk', 'en', 'arac'),
  }),
});

const sifirdan = kodSekmesi(
  'Python',
  [
    ...ARACLI_ISTEK,
    ...DONGU,
    '# Örnek veriler ve yardımcı',
    '# işlevler defterde durur.',
    'def calistir(ad, argumanlar):',
    '    a = json.loads(argumanlar)',
    '    return DUKKAN[ad](**a)',
    '',
    'istek = ISTEKLER[{oge:t}]',
    'mesajlar = [',
    '    {"role": "system",',
    '     "content": SISTEM},',
    '    {"role": "user",',
    '     "content": istek["metin"]}]',
    'print(dongu(mesajlar, ARACLAR,',
    '            calistir, sinir=4))',
  ],
  {
    gorev: ['istek = ISTEKLER'],
    prompt: [['mesajlar = [', 5]],
    araclar: [['def dongu', 19], ['def calistir', 3]],
    cevap: [['def cagir', 20], ['print(dongu', 2]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [...SDK_ARACLI, ...DONGU, 'istek = ISTEKLER[{oge:t}]', 'print(dongu(mesajlar(istek),', '            ARACLAR, calistir))'],
  { araclar: [['def dongu', 19]], cevap: [['def cagir', 10], ['print(dongu', 2]] },
);

export default araclarKonusu({
  slug: 'arac-kullanimi',
  sira: 5,
  onKosul: ['yapay-zeka-araclari/sohbet-asistani', 'prompt/cikti-bicimi'],
  ilgili: ['yapay-zeka-araclari/ajanlar', 'yapay-zeka-araclari/kod-asistanlari'],
  ayar,
  varsayilan: { tur: 0, oge: 0 },
  sifirdan,
  kutuphane,
  turGirdisi: false,
});
