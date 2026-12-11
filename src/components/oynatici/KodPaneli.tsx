import type { EntityState } from '@root101/cekirdek';
import { useEffect, useId, useRef, useState } from 'react';
import { koduDoldur, sayi } from '@/lib/bicim.ts';
import type { KodSekmesi } from '@/lib/konu.ts';
import type { Dil, UiMetni } from '@/i18n/ui.ts';

interface Props {
  readonly kod: { readonly sifirdan: KodSekmesi; readonly kutuphane: KodSekmesi };
  readonly girdi: Readonly<Record<string, number>>;
  readonly anahtar: string;
  readonly degerler: EntityState | undefined;
  readonly colab: string;
  readonly ui: UiMetni;
  readonly dil: Dil;
}

type Sekme = 'sifirdan' | 'kutuphane';

// Sahnenin altındaki kod: o adımın satırları yanar, yanında değişkenlerin o anki değerleri durur.
export default function KodPaneli({ kod, girdi, anahtar, degerler, colab, ui, dil }: Props) {
  const [sekme, setSekme] = useState<Sekme>('sifirdan');
  const kimlik = useId();
  const secili = kod[sekme];
  const yanan = new Set(secili.isaret[anahtar] ?? []);
  const sekmeler: [Sekme, string][] = [
    ['sifirdan', ui.sifirdan],
    ['kutuphane', `${ui.kutuphaneyle}: ${kod.kutuphane.kutuphane}`],
  ];
  const gosterilen = Object.entries(degerler ?? {}).filter(([ad, v]) => ad !== 'opacity' && typeof v === 'number');
  const liste = useRef<HTMLOListElement | null>(null);

  // Yanan satır panelin görünen kısmının dışındaysa panel o satıra kayar; sayfa yerinde kalır.
  useEffect(() => {
    const ilk = liste.current?.querySelector<HTMLElement>('li.yanik');
    const kap = liste.current?.closest<HTMLElement>('.panel-govde');
    if (!ilk || !kap) return;
    const ust = ilk.offsetTop - kap.offsetTop;
    if (ust < kap.scrollTop || ust + ilk.offsetHeight > kap.scrollTop + kap.clientHeight) {
      kap.scrollTop = Math.max(0, ust - kap.clientHeight / 3);
    }
  }, [anahtar, sekme]);

  return (
    <section className="kod-paneli" aria-label={ui.kod}>
      <div className="kod-ust">
        <div role="tablist" aria-label={ui.kod} className="sekmeler">
          {sekmeler.map(([s, ad]) => (
            <button
              key={s}
              type="button"
              role="tab"
              id={`${kimlik}-${s}`}
              aria-selected={sekme === s}
              aria-controls={`${kimlik}-panel`}
              tabIndex={sekme === s ? 0 : -1}
              onClick={() => setSekme(s)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.stopPropagation();
                  e.preventDefault();
                  const yeni = s === 'sifirdan' ? 'kutuphane' : 'sifirdan';
                  setSekme(yeni);
                  // Odak yeni sekmeye geçer; eski düğme tabIndex -1 olduğu için odak orada kalırsa ikinci basış boşa gider.
                  document.getElementById(`${kimlik}-${yeni}`)?.focus();
                }
              }}
            >
              {ad}
            </button>
          ))}
        </div>
        <a className="colab" href={colab} target="_blank" rel="noopener noreferrer">
          {ui.colab}
        </a>
      </div>
      <div className="kod-govde" role="tabpanel" id={`${kimlik}-panel`} aria-labelledby={`${kimlik}-${sekme}`}>
        <ol className="kod-satirlari" lang="en" ref={liste}>
          {secili.satirlar.map((s, i) => (
            <li key={i} className={yanan.has(i + 1) ? 'yanik' : undefined}>
              <code>{koduDoldur(s, girdi) || ' '}</code>
            </li>
          ))}
        </ol>
        <dl className="degerler" aria-label={ui.degerler}>
          {gosterilen.map(([ad, v]) => (
            <div key={ad}>
              <dt lang="en">{ad}</dt>
              <dd>{sayi(v as number, dil)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
