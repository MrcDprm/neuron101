import type { APIContext } from 'astro';
import { siteAdresi, tamAdres } from '@/lib/adres.ts';

// Bütün siteye izin verilir; site haritasının adresi astro.config.mjs'deki site ayarından gelir.
export function GET({ site }: Pick<APIContext, 'site'>) {
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${tamAdres(siteAdresi(site), '/sitemap.xml')}\n`);
}
