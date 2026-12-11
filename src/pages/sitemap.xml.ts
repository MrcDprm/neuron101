import { YAZILMIS } from '@/lib/katalog.ts';
import { SITE } from '@/lib/yapisalVeri.ts';
import { konuAdresi } from '@/lib/yol.ts';

// Site haritası: ana sayfa ve yazılmış her konu, iki dildeki adresiyle. Her adresin yanında öteki dildeki karşılığı
// da yazılır; arama motoru iki sayfayı aynı içeriğin iki dili olarak tanır. 404 sayfası haritada yoktur.
const cift = (tr: string, en: string) => {
  const diller = `<xhtml:link rel="alternate" hreflang="tr" href="${SITE}${tr}"/><xhtml:link rel="alternate" hreflang="en" href="${SITE}${en}"/><xhtml:link rel="alternate" hreflang="x-default" href="${SITE}${tr}"/>`;
  return [tr, en].map((a) => `<url><loc>${SITE}${a}</loc>${diller}</url>`).join('\n');
};

export function GET() {
  const satirlar = [cift('/', '/en')];
  for (const y of YAZILMIS) {
    const tr = konuAdresi(y.yol, 'tr');
    const en = konuAdresi(y.yol, 'en');
    if (tr && en) satirlar.push(cift(tr, en));
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${satirlar.join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
