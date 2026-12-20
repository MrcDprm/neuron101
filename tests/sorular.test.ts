import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { YAZILMIS } from '@/lib/katalog';
import { konuMetniSemasi } from '@/lib/metin-semasi';

// Kendini sına soruları cevabı ele vermemeli: doğru şık en uzun yanlış şıktan uzun olmaz ve hep aynı yerde durmaz. Şıkların sırası
// iki dilde aynıdır, böylece iki dilin doğru cevabı da aynı yerdedir.
const sorularOf = (klasor: string, dil: 'tr' | 'en') => {
  const ham = readFileSync(new URL(`../icerik/${klasor}/${dil}.mdx`, import.meta.url), 'utf8');
  return konuMetniSemasi.parse(parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(ham)?.[1] ?? '')).sorular;
};
const konular = YAZILMIS.map((y) => ({ ...y, tr: sorularOf(y.klasor, 'tr'), en: sorularOf(y.klasor, 'en') }));

describe('kendini sına soruları', () => {
  it('doğru şık hiçbir dilde yanlış şıkların en uzunundan uzun değil', () => {
    const uzunlar = konular.flatMap((k) =>
      (['tr', 'en'] as const).flatMap((dil) =>
        k[dil].flatMap((s, i) => {
          const boylar = s.secenekler.map((x) => x.length);
          const enUzunYanlis = Math.max(...boylar.filter((_, j) => j !== s.dogru));
          return boylar[s.dogru]! > enUzunYanlis ? [`${k.yol} soru ${i + 1} ${dil}: ${boylar.join(', ')}`] : [];
        }),
      ),
    );
    expect(uzunlar).toEqual([]);
  });

  it('iki dilde soru sayısı, şık sayısı ve doğru şıkkın yeri aynı', () => {
    for (const k of konular) {
      expect(k.en.length, k.yol).toBe(k.tr.length);
      k.tr.forEach((s, i) => {
        expect(k.en[i]!.secenekler.length, `${k.yol} soru ${i + 1}`).toBe(s.secenekler.length);
        expect(k.en[i]!.dogru, `${k.yol} soru ${i + 1}`).toBe(s.dogru);
      });
    }
  });

  it('her ünitede doğru şık yerlere dengeli dağılır', () => {
    const uniteler = Map.groupBy(konular, (k) => k.konu.unite);
    for (const [unite, liste] of uniteler) {
      const sorular = liste.flatMap((k) => k.tr);
      const sayilar = [0, 1, 2].map((yer) => sorular.filter((s) => s.dogru === yer).length);
      // Her yer yaklaşık üçte bir pay alır. İki şıklı sorularda üçüncü yer olmadığı için alt sınır beşte birdir;
      // hiçbir yer de yarıdan fazlasını almaz.
      const ozet = `${unite}: ${sayilar.join(', ')}`;
      expect(Math.min(...sayilar), ozet).toBeGreaterThanOrEqual(sorular.length / 5);
      expect(Math.max(...sayilar), ozet).toBeLessThanOrEqual(sorular.length / 2);
    }
  });
});
