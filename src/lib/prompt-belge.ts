import type { Vurgu } from '@/components/sahneler/MesajSahnesi.tsx';
import { sayilar } from './prompt.ts';
import { cevapOf, type Baglam, type Dil, type Oge, type PromptVerisi } from './prompt-konusu.ts';

// Dükkan belgesini kullanan konuların ortak parçaları: bağlam vermek ve halüsinasyonu azaltmak. İki konu da cevabı
// scripts/prompt_puanla.py'deki belge_cevabi ile puanlar; burada yalnızca sahnenin vurguları ve sayıları var.

const DILLER = [
  ['tr', 'Tr'],
  ['en', 'En'],
] as const;

// Puanlamanın okuduğu sayılarla aynı desen: prompt.ts'deki sayilar her eşleşmeyi bir sayıya çevirir.
const SAYI = /[0-9]+(?:[.,][0-9]+)*/g;

const sorusu = (v: PromptVerisi, tur: string, dil: Dil, oge: string): string => {
  const blok = v.bloklar[tur]?.[dil]?.[oge]?.find(([ad]) => ad === 'soru');
  return blok ? (v.metinler[blok[1]] ?? '') : '';
};

// Sayının sahnede aranacak parçası: sayıyı taşıyan boşluksuz kelimenin tamamı, örneğin **750 ya da 17:00'de. Sahne satırları
// boşluklardan bölüp tek boşlukla birleştirir; parça bu yüzden boşluk içermez. Kısa bir parça cevabın daha önceki
// bir yerinde de geçiyorsa, örneğin 600'den sonra gelen 0, sonraki kelimeyle birlikte aranır.
function parca(c: string, i: number, n: number): string {
  let bas = i;
  while (bas > 0 && !/\s/.test(c[bas - 1]!)) bas--;
  let son = i + n;
  while (son < c.length && !/\s/.test(c[son]!)) son++;
  const p = c.slice(bas, son);
  if (!c.slice(0, bas).includes(p)) return p;
  const sonraki = /^\s+(\S+)/.exec(c.slice(son));
  return sonraki ? `${p} ${sonraki[1]}` : p;
}

// Cevabı belgede olan soruda beklenen sayı geçiyorsa o sayı doğru diye işaretlenir; geçmiyorsa sorunun kendisinde
// olmayan bütün sayılar yanlış diye. Cevabı belgede olmayan soruda belgede geçmeyen sayılar yanlıştır: puanlamanın
// uydurma saydığı sayılar.
export function belgeVurgusu(v: PromptVerisi) {
  const belge = { tr: sayilar(v.belge?.tr ?? ''), en: sayilar(v.belge?.en ?? '') };
  return (cevap: string, oge: Oge, dil: Dil, tur: string): Vurgu[] => {
    const bulunan = [...cevap.matchAll(SAYI)].map((m) => ({ metin: parca(cevap, m.index, m[0].length), x: sayilar(m[0])[0]! }));
    const beklenen = oge.cevap === null || oge.cevap === undefined ? null : Number(oge.cevap);
    let secilen: Vurgu[];
    if (beklenen === null) secilen = bulunan.filter((b) => !belge[dil].includes(b.x)).map((b) => ({ metin: b.metin, tur: 'yanlis' }));
    else if (bulunan.some((b) => b.x === beklenen)) secilen = bulunan.filter((b) => b.x === beklenen).map((b) => ({ metin: b.metin, tur: 'dogru' }));
    else {
      const soru = sayilar(sorusu(v, tur, dil, oge.id));
      secilen = bulunan.filter((b) => !soru.includes(b.x)).map((b) => ({ metin: b.metin, tur: 'yanlis' }));
    }
    // Aynı parça iki sayı taşıyabilir, 17:00 gibi; bir kez işaretlenir.
    return secilen.filter((s, i) => secilen.findIndex((t) => t.metin === s.metin) === i);
  };
}

// Sahnenin sayıları: seçilen cevaptaki sayılar ve belgede geçmeyenleri, her türün verilen ölçülerinin yüzdesi ve
// kayıtlı cevap sayısı, beklenen cevap ve setin iki grubunun büyüklüğü. Kaydı olmayan türün oranları 0 yazılır;
// kayıtlı cevap sayısı bunu ayrıca gösterir.
export function belgeHesabi(b: Baglam, olculer: readonly string[]): Record<string, number> {
  const { v, tur, ogeler } = b;
  const [buyuk] = v.modeller;
  const sonuc: Record<string, number> = {};
  for (const [d, s] of DILLER) {
    const c = cevapOf(v, buyuk!, tur, d, ogeler[d].id);
    const belge = sayilar(v.belge?.[d] ?? '');
    const sayi = c ? sayilar(c.c) : [];
    sonuc[`sayi${s}`] = sayi.length;
    sonuc[`dis${s}`] = sayi.filter((x) => !belge.includes(x)).length;
    v.turler.forEach((t, i) => {
      const o = v.oranlar[`${buyuk}/${t.ad}/${d}`];
      for (const ad of olculer) sonuc[`${ad}${i}${s}`] = 100 * (o?.[ad] ?? 0);
      sonuc[`kayit${i}${s}`] = o?.['n'] ?? 0;
    });
  }
  const cevapli = v.ogeler.tr.filter((o) => o.cevap !== null && o.cevap !== undefined).length;
  sonuc['beklenen'] = Number(ogeler.tr.cevap ?? 0);
  sonuc['cevapli'] = cevapli;
  sonuc['cevapsiz'] = v.ogeler.tr.length - cevapli;
  return sonuc;
}

// Puan adımı dile göre değişmesin diye sorunun türüne göre seçilir: iki dilin soruları aynı sırada ve aynı
// cevaplıdır, ama cevapların puanı dilden dile değişebilir.
export const belgePuanAdimi = (b: Baglam): string => (b.ogeler.tr.cevap === null || b.ogeler.tr.cevap === undefined ? 'puan-yok' : 'puan-belgede');
