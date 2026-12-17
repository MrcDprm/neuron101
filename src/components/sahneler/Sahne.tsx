import type { SceneState, Value } from '@root101/cekirdek';
import type { TutamacYeri } from '@/lib/donusum.ts';
import type { SahneVerisi } from '@/lib/sahne.ts';
import type { SecimBilgisi } from '@/lib/secim.ts';
import type { UiMetni } from '@/i18n/ui.ts';
import AgacSahnesi from './AgacSahnesi.tsx';
import AgSahnesi from './AgSahnesi.tsx';
import AraziSahnesi from './AraziSahnesi.tsx';
import BantSahnesi from './BantSahnesi.tsx';
import DuzlemSahnesi, { duzlemYerlesimi, type Etiket } from './DuzlemSahnesi.tsx';
import CarkSahnesi from './CarkSahnesi.tsx';
import GrafikSahnesi from './GrafikSahnesi.tsx';
import HaritaSahnesi from './HaritaSahnesi.tsx';
import LabirentSahnesi, { labirentSecimi } from './LabirentSahnesi.tsx';
import MesajSahnesi, { gorunenCevaplar, sahnedekiIstem, sahnedekiSesler } from './MesajSahnesi.tsx';
import PikselSahnesi from './PikselSahnesi.tsx';
import TezgahSahnesi from './TezgahSahnesi.tsx';
import VeriSahnesi, { veriYerlesimi } from './VeriSahnesi.tsx';
import YuzeySahnesi from './YuzeySahnesi.tsx';

interface Props {
  readonly sahne: SahneVerisi;
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  readonly degerler: Readonly<Record<string, Value | undefined>>;
  readonly dil: 'tr' | 'en';
  readonly dar?: boolean;
  // Sahnenin üstündeki tutamaçlar; düzlem ve veri sahneleri etiketlerini bunların dışına yazar.
  readonly tutamaclar?: readonly TutamacYeri[];
  // Değer değiştirilirken bir önceki çizimin etiketleri; düzlem ve veri sahnelerinde etiketler yerlerinde kalmaya
  // çalışır.
  readonly onceki?: readonly Etiket[] | undefined;
  readonly secim?: string | null;
  readonly onSec?: ((id: string | null) => void) | undefined;
  // Seçili kalem ve kalemle dokunulan parça; yalnızca kalemi olan konularda.
  readonly kalem?: string | null;
  readonly onBoya?: ((id: string) => void) | undefined;
}

// Seçilebilir parçası olan sahneler için seçimin bilgisi; diğer sahnelerde seçim yoktur.
export function secimBilgisi(sahne: SahneVerisi, frame: SceneState, secim: string | null, ui: UiMetni, dil: 'tr' | 'en'): SecimBilgisi | null {
  if (!secim) return null;
  if (sahne.tur === 'labirent') return labirentSecimi(frame, secim, sahne.sayi, ui, dil);
  return null;
}

// Mesaj sahnesinde görünen cevapların tamamı; sahne cevabın ilk satırlarını gösterir, oynatıcı tamamını altında.
export function sahneCevaplari(sahne: SahneVerisi, frame: SceneState, dil: 'tr' | 'en'): { baslik: string; metin: string }[] {
  return sahne.tur === 'mesaj' ? gorunenCevaplar(frame, dil) : [];
}

export function sahneSesleri(sahne: SahneVerisi, frame: SceneState, dil: 'tr' | 'en'): { baslik: string; src: string }[] {
  return sahne.tur === 'mesaj' ? sahnedekiSesler(frame, dil) : [];
}

export function sahneIstemi(sahne: SahneVerisi, frame: SceneState, dil: 'tr' | 'en'): ReturnType<typeof sahnedekiIstem> {
  return sahne.tur === 'mesaj' ? sahnedekiIstem(frame, dil) : null;
}

export const secilebilirMi = (sahne: SahneVerisi): boolean => sahne.tur === 'labirent';

// Düzlem ve veri sahnesinde çizilen etiketler; öteki sahnelerin yerleşen etiketi yoktur. Oynatıcı bir değer
// değiştirilmeden hemen önce ekrandakileri bununla alır ve bir sonraki çizime onceki olarak verir.
export function sahneEtiketleri(
  sahne: SahneVerisi,
  frame: SceneState,
  etiketler: Readonly<Record<string, string>>,
  degerler: Readonly<Record<string, Value | undefined>>,
  dil: 'tr' | 'en',
  dar: boolean,
  tutamaclar: readonly TutamacYeri[],
  onceki: readonly Etiket[] | undefined,
): readonly Etiket[] | undefined {
  if (sahne.tur === 'veri') return veriYerlesimi(sahne.veri, frame, etiketler, degerler, dil, dar, tutamaclar, onceki).etiketler;
  if (sahne.tur === 'duzlem') return duzlemYerlesimi(sahne.duzlem, frame, etiketler, degerler, dil, dar, tutamaclar, onceki).etiketler;
  return undefined;
}

// Konunun sahne türüne göre doğru çizimi seçer.
export default function Sahne({ sahne, frame, baslik, etiketler, degerler, dil, dar = false, tutamaclar = [], onceki, secim = null, onSec, kalem = null, onBoya }: Props) {
  if (sahne.tur === 'arazi') return <AraziSahnesi arazi={sahne.arazi} frame={frame} baslik={baslik} etiketler={etiketler} dar={dar} />;
  if (sahne.tur === 'veri') {
    return (
      <VeriSahnesi
        veri={sahne.veri}
        frame={frame}
        baslik={baslik}
        etiketler={etiketler}
        degerler={degerler}
        dil={dil}
        dar={dar}
        tutamaclar={tutamaclar}
        onceki={onceki}
        kalem={kalem}
        onBoya={onBoya}
      />
    );
  }
  if (sahne.tur === 'piksel') {
    return <PikselSahnesi frame={frame} baslik={baslik} etiketler={etiketler} degerler={degerler} dil={dil} kalem={kalem} onBoya={onBoya} />;
  }
  if (sahne.tur === 'ag') return <AgSahnesi frame={frame} baslik={baslik} etiketler={etiketler} degerler={degerler} dil={dil} />;
  if (sahne.tur === 'tezgah') return <TezgahSahnesi frame={frame} baslik={baslik} etiketler={etiketler} dil={dil} />;
  if (sahne.tur === 'labirent') {
    return <LabirentSahnesi frame={frame} baslik={baslik} dil={dil} dar={dar} secim={secim} onSec={onSec} kalem={kalem} onBoya={onBoya} />;
  }
  if (sahne.tur === 'agac') return <AgacSahnesi frame={frame} baslik={baslik} etiketler={etiketler} dar={dar} />;
  if (sahne.tur === 'harita') return <HaritaSahnesi frame={frame} baslik={baslik} etiketler={etiketler} dar={dar} kalem={kalem} onBoya={onBoya} />;
  if (sahne.tur === 'carklar') return <CarkSahnesi frame={frame} baslik={baslik} etiketler={etiketler} degerler={degerler} dil={dil} />;
  if (sahne.tur === 'yuzey') return <YuzeySahnesi yuzey={sahne.yuzey} frame={frame} baslik={baslik} etiketler={etiketler} degerler={degerler} dil={dil} />;
  if (sahne.tur === 'mesaj') return <MesajSahnesi frame={frame} baslik={baslik} etiketler={etiketler} degerler={degerler} dil={dil} />;
  if (sahne.tur === 'bant') return <BantSahnesi frame={frame} baslik={baslik} etiketler={etiketler} degerler={degerler} dil={dil} />;
  if (sahne.tur === 'grafik') return <GrafikSahnesi frame={frame} baslik={baslik} etiketler={etiketler} degerler={degerler} dil={dil} />;
  return <DuzlemSahnesi duzlem={sahne.duzlem} frame={frame} baslik={baslik} etiketler={etiketler} degerler={degerler} dil={dil} dar={dar} tutamaclar={tutamaclar} onceki={onceki} />;
}
