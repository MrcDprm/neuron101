import type { Vurgu } from '@/components/sahneler/MesajSahnesi.tsx';
import type { Blok } from './mesaj-sahnesi.ts';
import type { Oge, PromptVerisi } from './prompt-konusu.ts';
import { ALANLAR, SIPARIS_ALANLARI, siparisPuani, type Dil, type SiparisBeklenen } from './prompt.ts';

// Sipariş setini kullanan prompt konularının ortak sahne parçaları: beklenen cevabın bloğu ve cevaptaki alanların
// doğru ya da yanlış vurgusu. Karar kaydı 010, bölüm 3 ve 4. Puanlamanın kendisi prompt.ts'tedir; burası yalnızca
// gösterir.

const DILLER: readonly Dil[] = ['tr', 'en'];
const BEKLENEN: Readonly<Record<Dil, string>> = { tr: 'Beklenen', en: 'Expected' };

// Beklenen cevap, örnek bloklarındaki yazımla: dilin alan adları, virgül ve iki noktadan sonra boşluk.
export function siparisJson(cevap: SiparisBeklenen, dil: Dil): string {
  return `{${SIPARIS_ALANLARI.map((k) => `${JSON.stringify(ALANLAR[dil][k])}: ${JSON.stringify(cevap[k])}`).join(', ')}}`;
}

// Görev adımının blokları: yalnızca müşteri mesajı ve altında beklenen cevap. Kurucu bu işleve dili ve örneği
// vermez; örnek, mesaj bloğunun metninden bulunur. Mesajlar iki dilde de birbirinden farklıdır.
export function siparisGorevi(v: PromptVerisi): (b: readonly Blok[]) => Blok[] {
  const harita = new Map<string, { dil: Dil; oge: Oge }>();
  for (const tur of Object.values(v.bloklar)) {
    for (const d of DILLER) {
      for (const o of v.ogeler[d]) {
        const son = tur[d]?.[o.id]?.at(-1);
        const metin = son ? v.metinler[son[1]] : undefined;
        if (metin !== undefined) harita.set(metin, { dil: d, oge: o });
      }
    }
  }
  return (b) => {
    const mesaj = b.at(-1);
    if (!mesaj) return [];
    const bulunan = harita.get(mesaj.metin);
    if (!bulunan) return [mesaj];
    return [mesaj, { baslik: BEKLENEN[bulunan.dil], metin: siparisJson(bulunan.oge.cevap as SiparisBeklenen, bulunan.dil), kod: true }];
  };
}

const kac = (metin: string, parca: string): number => metin.split(parca).length - 1;
const kacis = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Cevaptaki her alanın değeri, puanlamanın sonucuna göre doğru ya da yanlış vurgulanır. Sahne vurguyu satır satır
// arar: değer cevapta bir kez geçiyorsa yalnızca değer, örneğin "Tepebaşı", birden çok geçiyorsa alan adıyla
// birlikte vurgulanır; 5 değeri 25'in içinde de bulunmasın diye. Alan adı beklenenden farklıysa, örneğin ürün diye
// yazılmışsa, o alan vurgulanmaz; puanda yine yanlış sayılır. JSON bulunamazsa vurgu yoktur.
export function siparisVurgulari(cevap: string, oge: Oge, dil: Dil): Vurgu[] {
  const p = siparisPuani(cevap, oge.cevap as SiparisBeklenen, dil);
  if (!p.ayristi) return [];
  const sonuc: Vurgu[] = [];
  for (const k of SIPARIS_ALANLARI) {
    const m = new RegExp(`"${kacis(ALANLAR[dil][k])}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|-?[0-9]+(?:\\.[0-9]+)?|true|false|null)`).exec(cevap);
    if (!m) continue;
    const deger = m[1]!;
    sonuc.push({ metin: kac(cevap, deger) === 1 ? deger : m[0], tur: p.alanlar[k] ? 'dogru' : 'yanlis' });
  }
  return sonuc;
}
