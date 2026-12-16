import type { Vurgu } from '@/components/sahneler/MesajSahnesi.tsx';
import { MASKE } from '@/lib/araclar.ts';
import { araclarAyari, araclarVerisi } from '@/lib/araclar-konusu.ts';
import { araclarKonusu } from '@/lib/araclar-kod.ts';
import type { Oge } from '@/lib/prompt-konusu.ts';
import { katla } from '@/lib/prompt.ts';
import { ISTEK_SATIRLARI, kodSekmesi, SDK_SATIRLARI } from '@/lib/prompt-konusu.ts';
import V from '@/lib/araclar-gizlilik.json';

// Gizlilik ve güvenlik: müşteri mesajındaki kişisel bilgi, mesaj bir modele gönderilmeden önce maskelenir. Düzenli
// ifadeyle kodla maskeleme ile modele maskeletme karşılaştırılır. Ana ölçü gizlenen kişisel parçaların oranı;
// sipariş numarasının korunması ayrıca sayılır. Karar kaydı 011, 10. konu.
const veri = araclarVerisi(V);
const oran = (t: string, d: 'tr' | 'en', ad: string) => 100 * (veri.oranlar[`buyuk/${t}/${d}`]?.[ad] ?? 0);
const ETIKETLER: Readonly<Record<'tr' | 'en', readonly string[]>> = {
  tr: ['[AD]', MASKE.tr.telefon, MASKE.tr.eposta, '[ADRES]'],
  en: ['[NAME]', MASKE.en.telefon, MASKE.en.eposta, '[ADDRESS]'],
};

// Cevapta kalan kişisel parçalar kırmızı, etiketler toprak tonunda.
function vurgu(cevap: string, oge: Oge, d: 'tr' | 'en'): Vurgu[] {
  const kalan = ((oge['parcalar'] ?? []) as { tur: string; metin: string }[]).filter((p) => p.tur !== 'siparis' && katla(cevap).includes(katla(p.metin)) && cevap.includes(p.metin));
  return [...kalan.map((p) => ({ metin: p.metin, tur: 'yanlis' as const })), ...ETIKETLER[d].filter((e) => cevap.includes(e)).map((e) => ({ metin: e, tur: 'dogru' as const }))];
}

const ayar = araclarAyari(veri, 'gizlenen', {
  kisaAd: { tr: ['Kodla', 'Modelle'], en: ['With code', 'With the model'] },
  vurgu,
  modelAdi: (m, tur, d) => (tur === 'kod' ? (d === 'tr' ? 'Kodun çıktısı' : 'Output of the code') : d === 'tr' ? 'Büyük model' : 'Large model'),
  hesapEk: () => ({
    siparis0Tr: oran('kod', 'tr', 'siparis'),
    siparis1Tr: oran('model', 'tr', 'siparis'),
    siparis0En: oran('kod', 'en', 'siparis'),
    siparis1En: oran('model', 'en', 'siparis'),
    tam0Tr: oran('kod', 'tr', 'tam'),
    tam1Tr: oran('model', 'tr', 'tam'),
    tam0En: oran('kod', 'en', 'tam'),
    tam1En: oran('model', 'en', 'tam'),
  }),
});

const sifirdan = kodSekmesi(
  'Python',
  [
    'import re',
    ...ISTEK_SATIRLARI,
    '# Örnek veriler defterde durur.',
    'EPOSTA = re.compile(',
    '    r"[A-Za-z0-9._%+-]+@"',
    '    r"[A-Za-z0-9-]+"',
    '    r"(\\.[A-Za-z0-9-]+)+")',
    'TELEFON = re.compile(',
    '    r"\\+?[0-9]([0-9 .-]*[0-9])?")',
    '',
    'def maskele(metin, rakam=10):',
    '    metin = EPOSTA.sub(',
    '        "[EPOSTA]", metin)',
    '    def tel(m):',
    '        n = sum(c.isdigit()',
    '                for c in m.group())',
    '        return ("[TELEFON]"',
    '                if n >= rakam',
    '                else m.group())',
    '    return TELEFON.sub(tel, metin)',
    '',
    'mesaj = MESAJLAR[{oge:t}]',
    'if {tur:t} == 0:',
    '    print(maskele(mesaj["metin"]))',
    'else:',
    '    print(sor([{"role": "user",',
    '        "content": SABLON.format(',
    '            metin=mesaj["metin"])}]))',
  ],
  {
    gorev: ['mesaj = MESAJLAR'],
    prompt: [['EPOSTA = ', 6], ['def maskele', 10], ['else:', 4]],
    cevap: [['if {tur:t}', 6]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [...SDK_SATIRLARI, 'mesaj = MESAJLAR[{oge:t}]', 'print(sor(maskele_mesajlari(mesaj)))'],
  { cevap: [['istemci = OpenAI(', 5], ['def sor', 10], 'print(sor'] },
);

export default araclarKonusu({
  slug: 'gizlilik',
  sira: 10,
  onKosul: ['yapay-zeka-araclari/sohbet-asistani', 'prompt/prompt-injection'],
  ilgili: ['yapay-zeka-araclari/bellek', 'yapay-zeka-araclari/api'],
  ayar,
  varsayilan: { tur: 1, oge: 0 },
  sifirdan,
  kutuphane,
});
