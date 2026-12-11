import type { SceneState, Value } from '@root101/cekirdek';
import { useRef, type MouseEvent, type PointerEvent } from 'react';
import { RENK } from '@neuron101/cizim';
import { doldur } from '@/lib/bicim.ts';
import type { LabirentSayisi } from '@/lib/konu.ts';
import type { SecimBilgisi } from '@/lib/secim.ts';
import { UI, type UiMetni } from '@/i18n/ui.ts';
import { useIzgaraKlavyesi } from './izgaraKlavyesi.ts';

// Labirent: duvarlar mürekkep blokları, çamur toprak tonu. Açılan hücreler toprakla dolar, sınırdaki hücrelerde
// göl mavisi bir halka durur, bulunan yol kırmızı bir rota çizgisidir. Arkada çizgi ya da kare deseni yoktur.
export const SAHNE = { genislik: 560, yukseklik: 336 } as const;
export const HUCRE = 40;
export const KOK = { x: 40, y: 36 } as const;

const sayiOf = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const yaziOf = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

// Labirent girdilerden kurulur ve sahneye satırları | ile birleşmiş tek yazı olarak gelir.
export const haritaOku = (frame: SceneState): string[] => yaziOf(frame['harita']?.['s']).split('|').filter(Boolean);

interface Props {
  readonly frame: SceneState;
  readonly baslik: string;
  readonly dar?: boolean;
  // Seçili hücre "satır,sütun" biçiminde. Hücreye tıklanınca bilgisi sağdaki kartta açılır, sahnenin üstünü örtmez.
  readonly secim?: string | null;
  readonly onSec?: ((id: string | null) => void) | undefined;
  // Kalem seçiliyse dokunulan ve üstünden geçilen hücreler boyanır; seçim yerine onBoya çağrılır.
  readonly kalem?: string | null;
  readonly onBoya?: ((id: string) => void) | undefined;
  // Klavye ipucu ve imlecin hücresinin duyurusu bu dilde yazılır.
  readonly dil?: 'tr' | 'en';
}

// Seçili hücrenin kartta görünen bilgisi: türü, aramadaki durumu ve konunun sayısı.
export function labirentSecimi(frame: SceneState, secim: string, sayi: LabirentSayisi, ui: UiMetni, dil: 'tr' | 'en'): SecimBilgisi | null {
  const [r, c] = secim.split(',').map(Number);
  if (r === undefined || c === undefined || !Number.isInteger(r) || !Number.isInteger(c)) return null;
  const harita = haritaOku(frame);
  const ch = harita[r]?.[c];
  if (ch === undefined) return null;
  const m = ui.labirent;
  const baslik = doldur(m.hucre, { r: r + 1, c: c + 1 }, dil);
  if (ch === '#') return { baslik, satirlar: [m.duvar] };
  const satirlar: string[] = [ch === 'S' ? m.baslangic : ch === 'G' ? m.hedef : ch === '~' ? m.camur : m.duz];
  const e = frame[`c-${r}-${c}`];
  const d = yaziOf(e?.['d']);
  if (d === 'acik' || d === 'sinir' || d === 'ziyaret' || d === 'yol') satirlar.push(m[d]);
  const n = Math.round(sayiOf(e?.['n'], -1));
  if (sayi && n >= 0) satirlar.push(doldur(m[sayi], { n }, dil));
  return { baslik, satirlar };
}

export default function LabirentSahnesi({ frame, baslik, dil = 'tr', dar = false, secim = null, onSec, kalem = null, onBoya }: Props) {
  const harita = haritaOku(frame);
  const sutun = harita[0]?.length ?? 0;
  // Bir çizgi boyunca en son boyanan hücre: aynı hücre art arda boyanmaz.
  const sonBoyanan = useRef<string | null>(null);
  const x = (c: number) => KOK.x + c * HUCRE;
  const y = (r: number) => KOK.y + r * HUCRE;
  const merkez = (r: number, c: number) => [x(c) + HUCRE / 2, y(r) + HUCRE / 2] as const;
  const rota = yaziOf(frame['rota']?.['s'])
    .split(' ')
    .filter(Boolean)
    .map((p) => p.split(',').map(Number) as [number, number]);
  const simdi = frame['simdi'];
  const [secR, secC] = secim ? secim.split(',').map(Number) : [];
  // Klavyeyle: kalem seçiliyse Enter hücreyi boyar, değilse fareyle tıklamak gibi hücreyi seçer ya da bırakır.
  const dokunulur = Boolean((kalem && onBoya) || onSec);
  const klavye = useIzgaraKlavyesi(harita.length, sutun, (r, c) => {
    const id = `${r},${c}`;
    if (kalem && onBoya) onBoya(id);
    else onSec?.(id === secim ? null : id);
  });
  // İmlecin hücresi ekran okuyucuya duyurulur: yeri ve türü, örneğin Satır 2, sütun 3, duvar.
  const ui = UI[dil];
  const tur: Readonly<Record<string, string>> = { '#': ui.kalemler.duvar, '~': ui.kalemler.camur, S: ui.kalemler.baslangic, G: ui.kalemler.hedef };
  const imlecHarfi = harita[klavye.imlec[0]]?.[klavye.imlec[1]] ?? '.';
  const duyuru = klavye.gorunur
    ? `${doldur(ui.labirent.hucre, { r: klavye.imlec[0] + 1, c: klavye.imlec[1] + 1 }, dil)}, ${(tur[imlecHarfi] ?? ui.kalemler.duz).toLocaleLowerCase(dil)}`
    : '';

  // Ekrandaki noktanın SVG koordinatından hücreyi bulur.
  function hucre(e: MouseEvent<SVGSVGElement> | PointerEvent<SVGSVGElement>): string | null {
    const m = e.currentTarget.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const c = Math.floor((p.x - KOK.x) / HUCRE);
    const r = Math.floor((p.y - KOK.y) / HUCRE);
    return r >= 0 && r < harita.length && c >= 0 && c < sutun ? `${r},${c}` : null;
  }

  // Aynı hücreye ikinci tıklama seçimi kaldırır. Kalem seçiliyse tıklama seçim yapmaz, boyar.
  function tikla(e: MouseEvent<SVGSVGElement>) {
    if (!onSec || kalem) return;
    const id = hucre(e);
    onSec(id === secim ? null : id);
  }

  // Hızlı sürüklemede iki olay arasında birkaç hücre geçilebilir: son boyanan hücreden şimdikine kadar aradaki
  // bütün hücreler de sırayla boyanır, çizgide boşluk kalmaz.
  function boya(e: PointerEvent<SVGSVGElement>) {
    const id = hucre(e);
    if (!id || id === sonBoyanan.current || !onBoya) return;
    const [r1, c1] = id.split(',').map(Number) as [number, number];
    const [r0, c0] = sonBoyanan.current ? (sonBoyanan.current.split(',').map(Number) as [number, number]) : [r1, c1];
    const adim = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0));
    for (let k = sonBoyanan.current ? 1 : 0; k <= adim; k++) {
      const t = adim === 0 ? 1 : k / adim;
      onBoya(`${Math.round(r0 + (r1 - r0) * t)},${Math.round(c0 + (c1 - c0) * t)}`);
    }
    sonBoyanan.current = id;
  }

  function bas(e: PointerEvent<SVGSVGElement>) {
    if (!kalem || !onBoya || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    sonBoyanan.current = null;
    boya(e);
  }

  function birak(e: PointerEvent<SVGSVGElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    sonBoyanan.current = null;
  }

  return (
    <svg
      viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`}
      role={dokunulur ? 'application' : 'img'}
      aria-label={dokunulur ? `${baslik}. ${ui.izgaraKlavye}` : baslik}
      {...(dokunulur ? klavye.svg : {})}
      className={kalem ? 'labirent-sahnesi boyanir' : onSec ? 'labirent-sahnesi secilebilir' : 'labirent-sahnesi'}
      onClick={tikla}
      onPointerDown={bas}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) boya(e);
      }}
      onPointerUp={birak}
      onPointerCancel={birak}
    >
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      <rect
        x={KOK.x - 3}
        y={KOK.y - 3}
        width={HUCRE * sutun + 6}
        height={HUCRE * harita.length + 6}
        rx={6}
        fill="none"
        stroke={RENK.murekkep}
        strokeWidth={2}
      />
      {harita.map((satir, r) =>
        [...satir].map((ch, c) => {
          const anahtar = `${r}-${c}`;
          if (ch === '#') {
            return <rect key={anahtar} x={x(c) + 1} y={y(r) + 1} width={HUCRE - 2} height={HUCRE - 2} rx={4} fill={RENK.murekkep} />;
          }
          const e = frame[`c-${r}-${c}`];
          const d = yaziOf(e?.['d']);
          const n = Math.round(sayiOf(e?.['n'], -1));
          const dolu = d === 'ziyaret' || d === 'yol';
          return (
            <g key={anahtar}>
              {ch === '~' && <rect x={x(c) + 1} y={y(r) + 1} width={HUCRE - 2} height={HUCRE - 2} rx={4} fill={RENK.toprak[3]} fillOpacity={0.55} />}
              {dolu && <rect x={x(c) + 3} y={y(r) + 3} width={HUCRE - 6} height={HUCRE - 6} rx={4} fill={RENK.toprak[1]} fillOpacity={0.9} />}
              {/* Telefonda sayı hücrenin ortasına büyük yazılır; sınır halkası bu yüzden hücre kenarına çizilir. */}
              {d === 'sinir' &&
                (dar ? (
                  <rect x={x(c) + 3} y={y(r) + 3} width={HUCRE - 6} height={HUCRE - 6} rx={6} fill="none" stroke={RENK.gol} strokeWidth={4} />
                ) : (
                  <circle cx={x(c) + HUCRE / 2} cy={y(r) + HUCRE / 2} r={8} fill="none" stroke={RENK.gol} strokeWidth={2.5} />
                ))}
              {n >= 0 && ch !== 'S' && ch !== 'G' && (
                <text
                  x={dar ? x(c) + HUCRE / 2 : x(c) + HUCRE - 5}
                  y={dar ? y(r) + HUCRE / 2 + 7 : y(r) + HUCRE - 6}
                  textAnchor={dar ? 'middle' : 'end'}
                  className={dar ? 'labirent-sayi dar' : 'labirent-sayi'}
                >
                  {n}
                </text>
              )}
            </g>
          );
        }),
      )}
      {rota.length > 1 && (
        <polyline
          points={rota.map(([r, c]) => merkez(r, c).join(',')).join(' ')}
          fill="none"
          stroke={RENK.rota}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {simdi && (
        <rect
          x={x(sayiOf(simdi['c'])) + 2}
          y={y(sayiOf(simdi['r'])) + 2}
          width={HUCRE - 4}
          height={HUCRE - 4}
          rx={5}
          fill="none"
          stroke={RENK.rota}
          strokeWidth={3}
        />
      )}
      {secR !== undefined && secC !== undefined && Number.isInteger(secR) && Number.isInteger(secC) && (
        <rect
          x={x(secC) - 1}
          y={y(secR) - 1}
          width={HUCRE + 2}
          height={HUCRE + 2}
          rx={6}
          fill="none"
          stroke={RENK.gol}
          strokeWidth={3}
          strokeDasharray="6 4"
          className="labirent-secim"
        />
      )}
      {harita.map((satir, r) =>
        [...satir].map((ch, c) => {
          const [cx, cy] = merkez(r, c);
          if (ch === 'S') {
            return (
              <g key={`s-${r}-${c}`}>
                <circle cx={cx} cy={cy} r={12} fill={RENK.pirinc} stroke={RENK.murekkep} strokeWidth={2} />
                <text x={cx} y={cy + 5} textAnchor="middle" className="labirent-harf">
                  S
                </text>
              </g>
            );
          }
          if (ch === 'G') {
            return (
              <g key={`g-${r}-${c}`}>
                <line x1={cx - 6} y1={cy + 14} x2={cx - 6} y2={cy - 14} stroke={RENK.murekkep} strokeWidth={2} />
                <path d={`M${cx - 6} ${cy - 14} L${cx + 12} ${cy - 8} L${cx - 6} ${cy - 2}Z`} fill={RENK.rota} stroke={RENK.murekkep} strokeWidth={1.5} />
              </g>
            );
          }
          return null;
        }),
      )}
      {dokunulur && klavye.gorunur && (
        <rect
          x={x(klavye.imlec[1]) - 2}
          y={y(klavye.imlec[0]) - 2}
          width={HUCRE + 4}
          height={HUCRE + 4}
          rx={7}
          fill="none"
          stroke={RENK.pirinc}
          strokeWidth={3.5}
          className="klavye-imleci"
        />
      )}
      {/* Görünmeyen duyuru: sahnenin dışında, ekran okuyucu imlecin hücresini buradan okur. */}
      {dokunulur && (
        <text x={-1000} y={-1000} aria-live="polite">
          {duyuru}
        </text>
      )}
      {/* Ajan konusunda o anki hücrede, S ve bayrağın da üstünde, ajanın baktığı yönü gösteren üçgen */}
      {simdi && typeof simdi['yon'] === 'number' && (
        <path
          d="M0 -11 L9 7 L-9 7Z"
          transform={`translate(${merkez(sayiOf(simdi['r']), sayiOf(simdi['c'])).join(' ')}) rotate(${sayiOf(simdi['yon']) * 90})`}
          fill={RENK.rota}
          stroke={RENK.murekkep}
          strokeWidth={1.5}
          className="labirent-ajan"
        />
      )}
    </svg>
  );
}
