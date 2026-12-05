import { rectPolygon, resolveStates } from '@root101/cekirdek';
import { describe, expect, it } from 'vitest';
import { GORUNUR, type Etiket } from '@/components/sahneler/DuzlemSahnesi.tsx';
import { SABIT_YAZI, TABLO, veriYerlesimi } from '@/components/sahneler/VeriSahnesi.tsx';
import type { TutamacYeri } from '@/lib/donusum';
import { YAZILMIS } from '@/lib/katalog';
import { halkaOf, KALABALIK } from '@/lib/tutamac';
import { ayniYerde, daire, etiketSorunlari, sabitSorunlari, sabitYaziCizimi, solukSorunlari, suruklemeYollari, TARAMA_SURESI, tutamaclarOf, yaziCizimi, type Cizim, type SolukYazi } from './etiket-denetimi';
import { dilMetinleri } from './etiket-metinleri';

const veriKonulari = YAZILMIS.flatMap((y) => (y.konu.sahne.tur === 'veri' ? [{ ...y, tanim: y.konu.sahne.veri }] : []));
const DURUMLAR = (['tr', 'en'] as const).flatMap((dil) => [false, true].map((dar) => [dil, dar] as const));

// Sahnenin sabit yazıları: eksenleriyle çentik sayıları, eksen adları ve gösterge yazısı, soluk çizilip
// çizilmedikleriyle.
function sabitYazilar(y: ReturnType<typeof veriYerlesimi>, dar: boolean): SolukYazi[] {
  const { centik: cb, eksen: eb } = SABIT_YAZI[dar ? 'dar' : 'genis'];
  const m = y.metre;
  return [
    ...y.xCentikleri.map((c) => ({ ...c, id: `çentik ${c.metin}`, boy: cb, eksen: 'x' as const })),
    ...y.yCentikleri.map((c) => ({ ...c, id: `çentik ${c.metin}`, boy: cb, eksen: 'y' as const })),
    ...[y.eksenAdlari.x, y.eksenAdlari.y].flatMap((a) => (a ? [{ ...a, id: `eksen ${a.metin}`, boy: eb }] : [])),
    ...(m && m.opak >= GORUNUR && m.metin ? [{ id: `gösterge ${m.metin}`, metin: m.metin, x: m.x - 8, y: m.y + 11, hiza: 'end' as const, boy: eb, soluk: m.soluk }] : []),
  ];
}

describe.each(veriKonulari.map((y) => [y.yol, y] as const))('%s veri sahnesi', (_, { konu, klasor, tanim }) => {
  const yollar = suruklemeYollari(konu);
  // Tutamaçların yeri dile ve boyuta bağlı değildir; her girdi ve adım için bir kez kurulur.
  const tutamacYerleri = new Map<string, TutamacYeri[]>();

  it.each(DURUMLAR)('etiketler hiçbir şeye binmez, sürüklerken önceki yerlerinde kalınca da; sabit yazılar birbirine binmez, hepsi sahnede kalır, halkanın altındaki yazı soluklaşır; dil %s, telefon boyunda: %s', (dil, dar) => {
    const metinler = dilMetinleri(klasor, dil);
    for (const yol of yollar) {
      // Her adımda bir önceki girdinin etiketleri; sürüklerken sahne bunları önceki yerler olarak alır.
      const onceki: (readonly Etiket[])[] = [];
      for (const girdi of yol) {
        resolveStates(konu.uret(girdi).timeline).forEach((d, i) => {
          const yer = `girdi ${JSON.stringify(girdi)}, adım ${i + 1}`;
          const degerler = { ...d['deger'], ...d['hesap'] };
          // Tutamaçlar sabit yazıların yerini değiştirmez; halkanın altında kalanı soluklaştırır ve etiketlerin yerini
          // değiştirir. Önce tutamaçsız yerleşim kurulur, sabit yazılar ondan denetlenir; soluk yazılar ve etiketler
          // için yerleşim tutamaçlarla yeniden kurulur.
          const y = veriYerlesimi(tanim, d, metinler, degerler, dil, dar);
          // Sabit yazılar, gösterge ve tablo; birbirlerine dar kutuyla, etiketlere geniş kutuyla bakılır.
          const yazilar = sabitYazilar(y, dar);
          const kutular: Cizim[] = [];
          const m = y.metre;
          if (m && m.opak >= GORUNUR) kutular.push({ id: 'gösterge', parca: rectPolygon({ x: m.x, y: m.y, width: m.genislik, height: m.yukseklik }) });
          if (y.tablo && y.tablo.opak >= GORUNUR) {
            const yukseklik = TABLO.satir * (y.tablo.satirlar.length + 1) + 4;
            kutular.push({ id: 'tablo', parca: rectPolygon({ x: TABLO.x, y: TABLO.y - TABLO.satir, width: TABLO.sutun[0] + TABLO.sutun[1], height: yukseklik }) });
          }
          expect(sabitSorunlari([...yazilar.map(sabitYaziCizimi), ...kutular]), yer).toEqual([]);
          // Soluk yazı her karede denetlenir, etiketsiz karelerde de; örneğin kernel konusunun karelerinde etiket yoktur.
          // Kalabalık halkalar zaten soluk çizildiği için altlarındaki yazı soluklaşmaz; etiketsiz bir karede o zaman
          // tutamaçlı yerleşime gerek yoktur.
          let tutamaclar = tutamacYerleri.get(yer);
          if (!tutamaclar) tutamacYerleri.set(yer, (tutamaclar = tutamaclarOf(konu, girdi, d)));
          const tutamacli = tutamaclar.length > 0 && (y.etiketler.length > 0 || tutamaclar.length <= KALABALIK);
          const yt = tutamacli ? veriYerlesimi(tanim, d, metinler, degerler, dil, dar, tutamaclar) : y;
          expect(solukSorunlari(sabitYazilar(yt, dar), tutamaclar, halkaOf(dar)), yer).toEqual([]);
          // Çizilenlere yalnızca etiketler bakılır; etiketsiz bir karede, örneğin kümeleme sahnelerinin çoğunda,
          // noktaların biçimini kurmaya gerek yoktur.
          if (y.etiketler.length === 0) {
            onceki[i] = [];
            return;
          }
          const { etiketler } = yt;
          // Sürüklerken yerleşim: etiketler bir önceki girdideki yuvalarında kalmaya çalışır.
          const ys = onceki[i] ? veriYerlesimi(tanim, d, metinler, degerler, dil, dar, tutamaclar, onceki[i]) : yt;
          onceki[i] = ys.etiketler;
          const noktalar: Cizim[] = y.noktalar
            .filter((n) => n.opak >= GORUNUR)
            .map((n) => {
              const r = n.merkez ? 8.5 : 5.5;
              return { id: n.id, parca: n.kare ? rectPolygon({ x: n.x - r, y: n.y - r, width: 2 * r, height: 2 * r }) : daire(n.x, n.y, 6.75) };
            });
          const capalar = new Map(y.noktalar.map((n) => [n.id, n] as const));
          const cizimler = [...yazilar.map(yaziCizimi), ...kutular, ...noktalar];
          expect(etiketSorunlari(etiketler, cizimler, capalar, halkaOf(dar), tutamaclar), yer).toEqual([]);
          if (!ayniYerde(ys.etiketler, etiketler)) expect(etiketSorunlari(ys.etiketler, cizimler, capalar, halkaOf(dar), tutamaclar), `${yer}, sürüklerken`).toEqual([]);
        });
      }
    }
  }, TARAMA_SURESI);
});
