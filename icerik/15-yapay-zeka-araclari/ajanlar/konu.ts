import { araclarAyari, araclarVerisi, izAdimi } from '@/lib/araclar-konusu.ts';
import { ARACLI_ISTEK, araclarKonusu, DONGU, SDK_ARACLI } from '@/lib/araclar-kod.ts';
import { sabitSayi } from '@/lib/bicim.ts';
import { kodSekmesi } from '@/lib/prompt-konusu.ts';
import V from '@/lib/araclar-ajanlar.json';

// Ajanlar: aynı araç döngüsü, birkaç adım gerektiren görevlerde. Model önce siparişe bakar, sonra iade kaydı açar
// ya da açılamayacağını söyler. Ana ölçü görevin bitmesi: dükkandaki son durum ve cevap beklenenle aynı. Adım
// sınırı sekizdir. Karar kaydı 011, 6. konu.
const veri = araclarVerisi(V);
const SINIR = 8;
const oran = (m: string, d: 'tr' | 'en', ad: string) => veri.oranlar[`${m}/dongu/${d}`]?.[ad] ?? 0;

const ayar = araclarAyari(veri, 'basari', {
  oncekiAdimlar: () => [izAdimi(veri, 'buyuk')],
  // Şeritte görevi bitirme oranı ve ortalama adım sayısı; adım çubuğu adım sınırına göre.
  oranOgeleri: (m) => ({
    ogeler: [
      { metinTr: 'Görevi bitirdi', metinEn: 'Finished the task', degerTr: oran(m, 'tr', 'basari'), degerEn: oran(m, 'en', 'basari') },
      {
        metinTr: 'Ortalama adım',
        metinEn: 'Average steps',
        degerTr: oran(m, 'tr', 'adim') / SINIR,
        degerEn: oran(m, 'en', 'adim') / SINIR,
        yaziTr: sabitSayi(oran(m, 'tr', 'adim'), 1, 'tr'),
        yaziEn: sabitSayi(oran(m, 'en', 'adim'), 1, 'en'),
      },
    ],
    vurgu: 0,
  }),
  hesapEk: () => ({
    adimTr: oran('buyuk', 'tr', 'adim'),
    adimEn: oran('buyuk', 'en', 'adim'),
    adimKTr: oran('kucuk', 'tr', 'adim'),
    adimKEn: oran('kucuk', 'en', 'adim'),
    sinir: SINIR,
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
    'gorev = GOREVLER[{oge:t}]',
    'mesajlar = [',
    '    {"role": "system",',
    '     "content": SISTEM},',
    '    {"role": "user",',
    '     "content": gorev["metin"]}]',
    'cevap = dongu(mesajlar, ARACLAR,',
    '              calistir, sinir=8)',
    'print(cevap)',
    '',
    '# Başarı: dükkandaki son durum',
    'print(DUKKAN.iadeler)',
  ],
  {
    gorev: ['gorev = GOREVLER'],
    prompt: [['mesajlar = [', 5]],
    araclar: [['def dongu', 19], ['def calistir', 3]],
    cevap: [['def cagir', 20], ['cevap = dongu', 3]],
    'puan-dogru': [['# Başarı', 2]],
    'puan-yanlis': [['# Başarı', 2]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [...SDK_ARACLI, ...DONGU, 'gorev = GOREVLER[{oge:t}]', 'print(dongu(mesajlar(gorev),', '            ARACLAR, calistir))'],
  { araclar: [['def dongu', 19]], cevap: [['def cagir', 10], ['print(dongu', 2]] },
);

export default araclarKonusu({
  slug: 'ajanlar',
  sira: 6,
  onKosul: ['yapay-zeka-araclari/arac-kullanimi'],
  ilgili: ['yapay-zeka-araclari/kod-asistanlari', 'prompt/prompt-zinciri'],
  ayar,
  varsayilan: { tur: 0, oge: 0 },
  sifirdan,
  kutuphane,
  turGirdisi: false,
});
