import type { APIContext } from 'astro';
import { siteAdresi, tamAdres } from '@/lib/adres.ts';
import { YAZILMIS } from '@/lib/katalog.ts';
import { konuAdresi } from '@/lib/yol.ts';

// Site haritası: ana sayfa ve yazılmış her konu, iki dildeki adresiyle. Her adresin yanında öteki dildeki karşılığı
// da yazılır; arama motoru iki sayfayı aynı içeriğin iki dili olarak tanır. 404 sayfası haritada yoktur.
// Adresler canonical ile aynı işlevden, tamAdres'ten gelir.
const xmlKacis = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function haritaSatirlari(site: URL, tr: string, en: string): string {
  const a = { tr: xmlKacis(tamAdres(site, tr)), en: xmlKacis(tamAdres(site, en)) };
  const diller = `<xhtml:link rel="alternate" hreflang="tr" href="${a.tr}"/><xhtml:link rel="alternate" hreflang="en" href="${a.en}"/><xhtml:link rel="alternate" hreflang="x-default" href="${a.tr}"/>`;
  return [a.tr, a.en].map((loc) => `<url><loc>${loc}</loc>${diller}</url>`).join('\n');
}

export function GET({ site }: Pick<APIContext, 'site'>) {
  const s = siteAdresi(site);
  const satirlar = [haritaSatirlari(s, '/', '/en')];
  for (const y of YAZILMIS) {
    const tr = konuAdresi(y.yol, 'tr');
    const en = konuAdresi(y.yol, 'en');
    if (tr && en) satirlar.push(haritaSatirlari(s, tr, en));
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${satirlar.join('\n')}
</urlset>
`;
  return new Response(xml);
}
