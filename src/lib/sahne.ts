import type { AraziVerisi } from '@/components/sahneler/AraziSahnesi.tsx';
import type { YuzeyVerisi } from '@/components/sahneler/YuzeySahnesi.tsx';
import { araziOrnekle } from './arazi.ts';
import { yuzeyVerisi } from './yuzey-bant.ts';
import type { DuzlemTanimi, LabirentSayisi, SahneTanimi, VeriTanimi } from './konu.ts';

// Sahne tanımının sayfaya gönderilebilen hali: fonksiyonlar örneklenir, geri kalan olduğu gibi gider.
export type SahneVerisi =
  | { readonly tur: 'arazi'; readonly arazi: AraziVerisi }
  | { readonly tur: 'duzlem'; readonly duzlem: DuzlemTanimi }
  | { readonly tur: 'veri'; readonly veri: VeriTanimi }
  | { readonly tur: 'tezgah' }
  | { readonly tur: 'ag' }
  | { readonly tur: 'piksel' }
  | { readonly tur: 'grafik' }
  | { readonly tur: 'bant' }
  | { readonly tur: 'mesaj' }
  | { readonly tur: 'carklar' }
  | { readonly tur: 'labirent'; readonly sayi: LabirentSayisi }
  | { readonly tur: 'agac' }
  | { readonly tur: 'harita' }
  | { readonly tur: 'yuzey'; readonly yuzey: YuzeyVerisi };

export function sahneVerisi(t: SahneTanimi): SahneVerisi {
  if (t.tur === 'arazi') return { tur: 'arazi', arazi: araziOrnekle(t.arazi) };
  if (t.tur === 'yuzey') return { tur: 'yuzey', yuzey: yuzeyVerisi(t.yuzeyler) };
  return t;
}
