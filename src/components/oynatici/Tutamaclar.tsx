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
  // Görünüm için tutulan tutamaç; sürüklemenin kendisi aşağıdaki ref'tedir.
  const [tutulan, setTutulan] = useState<string | null>(null);
  // Süren sürükleme: tutulan parça, onu tutan parmak ya da fare, parmağın tutulduğu yer ile çapa arasındaki fark.
  // Fark sayesinde parça tutulduğu yerden kaymadan sürüklenir. Aynı anda tek sürükleme olur; ikinci parmak yok
  // sayılır, yoksa iki parmak aynı parçayı çekiştirirdi.
  const surukleme = useRef<{ id: string; isaretci: number; fark: { x: number; y: number } } | null>(null);
  // Telefonda sahne küçüldüğü için dokunma alanı büyür.
  const alan = dar ? 34 : 20;
  const halka = halkaOf(dar);

  function pikselNoktasi(e: PointerEvent<SVGGElement>) {
    const m = katman.current?.getScreenCTM();
    return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null;
  }

  // Basılan noktayı dokunma alanında tutan tutamaçlar arasından merkezi en yakın olanı. Olayı alan tutamaç her
  // zaman adaydır. İki nokta aynı yerdeyse, örneğin biri ızgarada ötekinin üstüne bırakıldıysa, seçili olan tutulur.
  function enYakin(e: PointerEvent<SVGGElement>, hedef: Tutamac): Tutamac {
    const p = pikselNoktasi(e);
    if (!p) return hedef;
    const icinde = (t: Tutamac) =>
      t.genislik !== undefined && t.yukseklik !== undefined
        ? Math.abs(p.x - t.x) <= t.genislik / 2 && Math.abs(p.y - t.y) <= t.yukseklik / 2
        : (t.x - p.x) ** 2 + (t.y - p.y) ** 2 <= alan ** 2;
    const uzaklik = (t: Tutamac) => (t.x - p.x) ** 2 + (t.y - p.y) ** 2;
    const dahaIyi = (t: Tutamac, en: Tutamac) => uzaklik(t) < uzaklik(en) || (uzaklik(t) === uzaklik(en) && t.id === secili);
    return tutamaclar.filter(icinde).reduce((en, t) => (dahaIyi(t, en) ? t : en), hedef);
  }

  // Başka bir parmak hala bir tutamağı sürüklüyor mu? Kayıt kalmış ama hiçbir tutamak o parmağı tutmuyorsa
  // sürükleme bitmiştir; kayıt silinir, yoksa yeni sürükleme hiç başlayamazdı.
  function baskaSurukleme(isaretci: number): boolean {
    const s = surukleme.current;
    if (!s || s.isaretci === isaretci) return false;
    const suruyor = [...(katman.current?.querySelectorAll<SVGGElement>('.tutamac') ?? [])].some((g) => g.hasPointerCapture(s.isaretci));
    if (!suruyor) surukleme.current = null;
    return suruyor;
  }

  function bas(e: PointerEvent<SVGGElement>, hedef: Tutamac) {
    if (e.button !== 0 || baskaSurukleme(e.pointerId)) return;
    const t = enYakin(e, hedef);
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
    surukleme.current = { id: t.id, isaretci: e.pointerId, fark: p ? { x: p.x - t.cx, y: p.y - t.cy } : { x: 0, y: 0 } };
    setTutulan(t.id);
    onSec(t.id);
  }

  // Hareket, basılan öğeden gelir; taşınan parça o öğe değil, tutulan tutamaçtır. Yalnızca sürüklemeyi başlatan
  // parmağın hareketi sayılır.
  function tasi(e: PointerEvent<SVGGElement>) {
    const s = surukleme.current;
    if (!s || e.pointerId !== s.isaretci) return;
    const p = pikselNoktasi(e);
    if (!p) return;
    const x = Math.min(donusum.genislik, Math.max(0, p.x - s.fark.x));
    const y = Math.min(donusum.yukseklik, Math.max(0, p.y - s.fark.y));
    onSurukle(s.id, donusum.geri(x, y));
  }

  // Parmak kalkınca, tarayıcı sürüklemeyi kesince ya da olayı tutan öğe ekrandan kalkınca sürükleme biter.
  function birak(e: PointerEvent<SVGGElement>) {
    if (surukleme.current?.isaretci !== e.pointerId) return;
    surukleme.current = null;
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
            onLostPointerCapture={birak}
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
