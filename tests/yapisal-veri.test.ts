import { describe, expect, it } from 'vitest';
import { YAZILMIS } from '@/lib/katalog';
import { anaSayfaVerisi, konuVerisi, ldJson, SITE } from '@/lib/yapisalVeri';
import { konuAdresi } from '@/lib/yol';
import { GET } from '@/pages/sitemap.xml';

describe('yapılandırılmış veri', () => {
  it('script etiketini kapatabilecek metin kaçışlanır, veri aynı kalır', () => {
    const veri = { name: 'a </script><b>' };
    const yazi = ldJson(veri);
    expect(yazi).not.toContain('<');
    expect(yazi).not.toContain('>');
    expect(JSON.parse(yazi)).toEqual(veri);
  });

  it('konu sayfası ders ve üç basamaklı yol verir', () => {
    const [ders, yol] = konuVerisi({
      dil: 'en',
      adres: '/en/learning/gradient-descent',
      ad: 'Gradient descent',
      tanim: 'tanım',
      zorluk: 'Medium',
      dakika: 8,
      uniteNo: 3,
      uniteAdi: 'Learning from examples',
    }) as [Record<string, unknown>, { itemListElement: { item: string }[] }];
    expect(ders['@type']).toBe('LearningResource');
    expect(ders['url']).toBe(`${SITE}/en/learning/gradient-descent`);
    expect(ders['timeRequired']).toBe('PT8M');
    expect(yol.itemListElement.map((o) => o.item)).toEqual([`${SITE}/en`, `${SITE}/en#u-3`, `${SITE}/en/learning/gradient-descent`]);
  });

  it('ana sayfa site ve kurs verir', () => {
    expect(anaSayfaVerisi('tr', 'ad', 'açıklama').map((v) => (v as { '@type': string })['@type'])).toEqual(['WebSite', 'Course']);
  });
});

describe('site haritası', () => {
  it('ana sayfayı ve yazılmış her konuyu iki dilde, karşılıklarıyla listeler', async () => {
    const xml = await GET().text();
    const adresler = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    expect(adresler).toHaveLength(2 + YAZILMIS.length * 2);
    expect(new Set(adresler).size).toBe(adresler.length);
    for (const y of YAZILMIS) {
      expect(adresler).toContain(`${SITE}${konuAdresi(y.yol, 'tr')}`);
      expect(adresler).toContain(`${SITE}${konuAdresi(y.yol, 'en')}`);
    }
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(adresler.length);
  });
});
