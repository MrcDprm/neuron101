import type { Vurgu } from '@/components/sahneler/MesajSahnesi.tsx';
import { alintiDenetimi } from '@/lib/araclar.ts';
import { araclarAyari, araclarVerisi, kaynakMetni } from '@/lib/araclar-konusu.ts';
import { araclarKonusu } from '@/lib/araclar-kod.ts';
import { ISTEK_SATIRLARI, kodSekmesi, SDK_SATIRLARI } from '@/lib/prompt-konusu.ts';
import V from '@/lib/araclar-ciktiyi-dogrulamak.json';

// Çıktıyı doğrulamak: RAG konusundaki sorular, modelden cevabı destekleyen cümleyi makaleden aynen alıntılaması
// istenerek yeniden sorulur. Kod alıntının bulunan makalelerde gerçekten geçip geçmediğini denetler. Ana ölçü
// cevabın doğruluğu; alıntının gerçek olma oranı ayrıca verilir. Karar kaydı 011, 9. konu.
const veri = araclarVerisi(V);
const oran = (t: string, d: 'tr' | 'en', ad: string) => 100 * (veri.oranlar[`buyuk/${t}/${d}`]?.[ad] ?? 0);

// Alıntı satırı gerçekse toprak tonunda, makalede yoksa kırmızıyla çizilir.
function vurgu(cevap: string, oge: Parameters<typeof kaynakMetni>[1], d: 'tr' | 'en', tur: string): Vurgu[] {
  if (tur !== 'alintili') return [];
  const satir = cevap.split('\n').find((s) => alintiDenetimi(s, '').var);
  if (!satir) return [];
  const metin = satir.slice(satir.indexOf(':') + 1).trim();
  return metin ? [{ metin, tur: alintiDenetimi(cevap, kaynakMetni(veri, oge, d)).gercek ? 'dogru' : 'yanlis' }] : [];
}

const ayar = araclarAyari(veri, 'dogru', {
  kisaAd: { tr: ['Alıntısız', 'Alıntılı'], en: ['No quote', 'With a quote'] },
  vurgu,
  hesapEk: () => ({
    gercekTr: oran('alintili', 'tr', 'gercek'),
    gercekEn: oran('alintili', 'en', 'gercek'),
    alintiTr: oran('alintili', 'tr', 'alinti'),
    alintiEn: oran('alintili', 'en', 'alinti'),
  }),
});

const sifirdan = kodSekmesi(
  'Python',
  [
    ...ISTEK_SATIRLARI,
    '# Örnek veriler ve yardımcı',
    '# işlevler defterde durur.',
    'soru = SORULAR[{oge:t}]',
    'bulunan = ara(soru, "gomme")',
    'kaynak = "\\n\\n".join(',
    '    m["metin"] for m in bulunan)',
    'prompt = SABLON.format(',
    '    makaleler=kaynak,',
    '    soru=soru["soru"])',
    'if {tur:t} == 1:',
    '    prompt += EK',
    'cevap = sor([{"role": "user",',
    '              "content": prompt}])',
    '',
    'def alinti(cevap, kaynak):',
    '    for s in cevap.split("\\n"):',
    '        k = katla(s)',
    '        if k.startswith(("alinti",',
    '                         "quote")):',
    '            a = s.split(":", 1)[1]',
    '            a = a.strip(" *\\"“”")',
    '            return katla(a) in katla(',
    '                kaynak)',
    '    return None',
    '',
    'print(alinti(cevap, kaynak))',
  ],
  {
    gorev: ['soru = SORULAR', ['bulunan = ara', 3]],
    prompt: [['prompt = SABLON', 5]],
    cevap: [['def sor', 21], ['cevap = sor', 2]],
    'puan-dogru': [['def alinti', 9], 'print(alinti'],
    'puan-yanlis': [['def alinti', 9], 'print(alinti'],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [...SDK_SATIRLARI, 'soru = SORULAR[{oge:t}]', 'print(sor(mesajlar(soru, {tur:t})))'],
  { cevap: [['istemci = OpenAI(', 5], ['def sor', 10], 'print(sor'] },
);

export default araclarKonusu({
  slug: 'ciktiyi-dogrulamak',
  sira: 9,
  onKosul: ['yapay-zeka-araclari/belgeyle-calismak', 'prompt/halusinasyon'],
  ilgili: ['prompt/prompt-olcmek', 'yapay-zeka-araclari/kod-asistanlari'],
  ayar,
  varsayilan: { tur: 1, oge: 0 },
  sifirdan,
  kutuphane,
});
