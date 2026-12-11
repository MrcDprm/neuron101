import { RENK } from '@neuron101/cizim';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Donusum, TutamacYeri } from '@/lib/donusum.ts';
import { halkaOf, KALABALIK } from '@/lib/tutamac.ts';

// Sahnede elle değiştirilebilen bir parçanın tutamacı, sahne pikselinde.
export interface Tutamac extends TutamacYeri {
  readonly id: string;
  readonly ad: string;
  readonly yon: 'x' | 'y' | 'xy' | 'yok';
}

interface Props {
  readonly donusum: Donusum;
  readonly tutamaclar: readonly Tutamac[];
  readonly secili: string | null;
  readonly dar: boolean;
  readonly onSec: (id: string) => void;
  // Sürüklenen nokta sahne biriminde.
  readonly onSurukle: (id: string, nokta: { x: number; y: number }) => void;
  // Ok tuşu: dx sağa ya da sola, dy yukarı ya da aşağı birer adım.
  readonly onTus: (id: string, dx: number, dy: number) => void;
}

const TUSLAR: Readonly<Record<string, readonly [number, number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

// Sahnenin üstünde, onunla aynı boyutta duran tutamaç katmanı. Tutamaçlar kesik kırmızı halkadır; tutulup
// sürüklenir, tıklanınca sağ panelde o parçanın değerleri açılır, ok tuşlarıyla da adım adım taşınır.
// Katmanın kendisi tıklamaları sahneye geçirir, yalnızca halkalar tutulur.
//
// Dokunma alanları halkadan büyüktür ve yakın noktalarda üst üste biner; tarayıcı olayı DOM'da sonra gelen
// tutamağa verir. Bu yüzden basılan yerde hangi alan üstte olursa olsun parmağa en yakın tutamaç tutulur. Yoksa
// bir komşunun yanına bırakılan nokta bir daha tutulamaz, parmak hep komşuyu yakalar.
export default function Tutamaclar({ donusum, tutamaclar, secili, dar, onSec, onSurukle, onTus }: Props) {
  const katman = useRef<SVGSVGElement | null>(null);
  const [tutulan, setTutulan] = useState<string | null>(null);
  // Parmağın tutulduğu yer ile çapa arasındaki fark: parça tutulduğu yerden kaymadan sürüklenir.
  const fark = useRef({ x: 0, y: 0 });
  // Telefonda sahne küçüldüğü için dokunma alanı büyür.
  const alan = dar ? 34 : 20;
  const halka = halkaOf(dar);

  function pikselNoktasi(e: PointerEvent<SVGGElement>) {
    const m = katman.current?.getScreenCTM();
    return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null;
  }

  // Basılan noktaya en yakın tutamaç. İki nokta aynı yerdeyse, örneğin biri ızgarada ötekinin üstüne
  // bırakıldıysa, seçili olan, yani az önce taşınan tutulur.
  function enYakin(e: PointerEvent<SVGGElement>, alan: Tutamac): Tutamac {
    const p = pikselNoktasi(e);
    if (!p) return alan;
    const uzaklik = (t: Tutamac) => (t.x - p.x) ** 2 + (t.y - p.y) ** 2;
    const dahaIyi = (t: Tutamac, en: Tutamac) => uzaklik(t) < uzaklik(en) || (uzaklik(t) === uzaklik(en) && t.id === secili);
    return tutamaclar.reduce((en, t) => (dahaIyi(t, en) ? t : en), alan);
  }

  function bas(e: PointerEvent<SVGGElement>, alan: Tutamac) {
    if (e.button !== 0) return;
    const t = enYakin(e, alan);
    // Sürüklenmeyen parça yalnızca seçilir; değeri sağ panelde açılır.
    if (t.yon === 'yok') {
      e.preventDefault();
      onSec(t.id);
      return;
    }
    // Varsayılan davranış kapatıldığı için odak kendiliğinden gelmez: ok tuşları bu parçayı taşısın diye verilir.
    // Olay komşu tutamaçtan gelmiş olabilir; odak tutulan tutamağa gider, işaretçi olayı alan öğede kalır.
    e.preventDefault();
    katman.current?.querySelector<SVGGElement>(`[data-tutamac="${CSS.escape(t.id)}"]`)?.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pikselNoktasi(e);
    fark.current = p ? { x: p.x - t.cx, y: p.y - t.cy } : { x: 0, y: 0 };
    setTutulan(t.id);
    onSec(t.id);
  }

  // Hareket, basılan öğeden gelir; taşınan parça o öğe değil, tutulan tutamaçtır.
  function tasi(e: PointerEvent<SVGGElement>) {
    const id = tutulan;
    if (id === null || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const p = pikselNoktasi(e);
    if (!p) return;
    const x = Math.min(donusum.genislik, Math.max(0, p.x - fark.current.x));
    const y = Math.min(donusum.yukseklik, Math.max(0, p.y - fark.current.y));
    onSurukle(id, donusum.geri(x, y));
  }

  function birak(e: PointerEvent<SVGGElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setTutulan(null);
  }

  function tus(e: KeyboardEvent<SVGGElement>, t: Tutamac) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      onSec(t.id);
      return;
    }
    const yon = TUSLAR[e.key];
    if (!yon) return;
    e.preventDefault();
    // Ok tuşları adım değiştirmesin: olay masaya ulaşmaz.
    e.stopPropagation();
    onTus(t.id, yon[0], yon[1]);
  }

  // Çok sayıda nokta tutamacı, örneğin kümelemedeki 25 müşteri, kırmızı halkalarıyla noktaların renklerini bastırır;
  // bu durumda halkalar soluk durur.
  const kalabalik = tutamaclar.length > KALABALIK;
  return (
    <svg ref={katman} className="tutamac-katmani" viewBox={`0 0 ${donusum.genislik} ${donusum.yukseklik}`}>
      {tutamaclar.map((t) => {
        const sinif = ['tutamac', `yon-${t.yon}`, secili === t.id ? 'secili' : '', tutulan === t.id ? 'tutuluyor' : ''].filter(Boolean).join(' ');
        return (
          <g
            key={t.id}
            data-tutamac={t.id}
            className={sinif}
            transform={`translate(${t.x.toFixed(1)} ${t.y.toFixed(1)})`}
            role="button"
            tabIndex={0}
            aria-label={t.ad}
            aria-pressed={secili === t.id}
            onPointerDown={(e) => bas(e, t)}
            onPointerMove={tasi}
            onPointerUp={birak}
            onPointerCancel={birak}
            onKeyDown={(e) => tus(e, t)}
          >
            {t.genislik !== undefined && t.yukseklik !== undefined ? (
              <>
                <rect x={-t.genislik / 2} y={-t.yukseklik / 2} width={t.genislik} height={t.yukseklik} className="tutamac-alani" />
                <rect
                  x={-t.genislik / 2 + 3}
                  y={-t.yukseklik / 2 + 3}
                  width={t.genislik - 6}
                  height={t.yukseklik - 6}
                  rx={3}
                  className="tutamac-halkasi kutu"
                  fill="none"
                  stroke={RENK.rota}
                />
              </>
            ) : (
              <>
                <circle r={alan} className="tutamac-alani" />
                <circle r={halka} className={kalabalik ? 'tutamac-halkasi kalabalik' : 'tutamac-halkasi'} fill="none" stroke={RENK.rota} />
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}
