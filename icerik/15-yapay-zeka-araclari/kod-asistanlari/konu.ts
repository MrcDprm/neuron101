import { araclarAyari, araclarVerisi, izAdimi, izOf } from '@/lib/araclar-konusu.ts';
import { ARACLI_ISTEK, araclarKonusu, DONGU, SDK_ARACLI } from '@/lib/araclar-kod.ts';
import { sabitSayi } from '@/lib/bicim.ts';
import { kodSekmesi } from '@/lib/prompt-konusu.ts';
import V from '@/lib/araclar-kod-asistanlari.json';

// Kod asistanları: araç döngüsü dosya okuyan, kod dosyasını yazan ve testleri çalıştıran üç araçla. Sekiz küçük
// Python hatası; ana ölçü son kodun bütün testleri geçmesi. Modelin kodu yalnızca kayıt sırasında, denetimden
// geçerse ve korumalı bir süreçte çalıştı; site ve defter kayıtlı sonucu okur. Karar kaydı 011, 7. konu.
const veri = araclarVerisi(V);
const SINIR = 8;
const oran = (d: 'tr' | 'en', ad: string) => veri.oranlar[`buyuk/dongu/${d}`]?.[ad] ?? 0;

const ayar = araclarAyari(veri, 'gecti', {
  oncekiAdimlar: () => [izAdimi(veri, 'buyuk')],
  oranOgeleri: () => ({
    ogeler: [
      { metinTr: 'Testler geçti', metinEn: 'Tests passed', degerTr: oran('tr', 'gecti'), degerEn: oran('en', 'gecti') },
      {
        metinTr: 'Ortalama adım',
        metinEn: 'Average steps',
        degerTr: oran('tr', 'adim') / SINIR,
        degerEn: oran('en', 'adim') / SINIR,
        yaziTr: sabitSayi(oran('tr', 'adim'), 1, 'tr'),
        yaziEn: sabitSayi(oran('en', 'adim'), 1, 'en'),
      },
    ],
    vurgu: 0,
  }),
  hesapEk: (b) => {
    const t = (d: 'tr' | 'en') => izOf(veri, 'buyuk', d, b.ogeler[d].id)?.son_test;
    return {
      adimTr: oran('tr', 'adim'),
      adimEn: oran('en', 'adim'),
      sinir: SINIR,
      gecenTr: t('tr')?.gecti ?? 0,
      toplamTr: t('tr')?.toplam ?? 0,
      gecenEn: t('en')?.gecti ?? 0,
      toplamEn: t('en')?.toplam ?? 0,
    };
  },
});

const sifirdan = kodSekmesi(
  'Python',
  [
    ...ARACLI_ISTEK,
    ...DONGU,
    '# Örnek veriler ve yardımcı',
    '# işlevler defterde durur.',
    'gorev = GOREVLER[{oge:t}]',
    'dosyalar = {',
    '    gorev["dosya"]: gorev["kod"],',
    '    "test_" + gorev["dosya"]:',
    '        gorev["testler"]}',
    '',
    'def calistir(ad, argumanlar):',
    '    a = json.loads(argumanlar)',
    '    if ad == "dosya_oku":',
    '        return {"icerik":',
    '            dosyalar.get(a["ad"])}',
    '    if ad == "dosya_yaz":',
    '        if a["ad"] != gorev["dosya"]:',
    '            return {"hata":',
    '                "sadece kod dosyası"}',
    '        dosyalar[a["ad"]] = (',
    '            a["icerik"])',
    '        return {"yazildi": True}',
    '    return testleri_calistir(',
    '        dosyalar[gorev["dosya"]],',
    '        gorev["testler"])',
    '',
    'mesajlar = [',
    '    {"role": "system",',
    '     "content": SISTEM},',
    '    {"role": "user", "content":',
    '     gorev["dosya"] + " dosyasında"',
    '     " bir sorun var: "',
    '     + gorev["istek"]}]',
    'print(dongu(mesajlar, ARACLAR,',
    '            calistir))',
  ],
  {
    gorev: ['gorev = GOREVLER', ['dosyalar = {', 4]],
    prompt: [['mesajlar = [', 7]],
    araclar: [['def dongu', 19], ['def calistir', 15]],
    cevap: [['def cagir', 20], ['print(dongu', 2]],
    'puan-dogru': [['    return testleri', 3]],
    'puan-yanlis': [['    return testleri', 3]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [...SDK_ARACLI, ...DONGU, 'gorev = GOREVLER[{oge:t}]', 'print(dongu(mesajlar(gorev),', '            ARACLAR, calistir))'],
  { araclar: [['def dongu', 19]], cevap: [['def cagir', 10], ['print(dongu', 2]] },
);

export default araclarKonusu({
  slug: 'kod-asistanlari',
  sira: 7,
  onKosul: ['yapay-zeka-araclari/ajanlar'],
  ilgili: ['yapay-zeka-araclari/gizlilik', 'yapay-zeka-araclari/ciktiyi-dogrulamak'],
  ayar,
  varsayilan: { tur: 0, oge: 0 },
  sifirdan,
  kutuphane,
  turGirdisi: false,
});
