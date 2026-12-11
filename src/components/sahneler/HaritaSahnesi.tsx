import type { SceneState, Value } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { BOLGELER, KOMSULAR, type Bolge } from '@/lib/kisit.ts';
import { dugmeTusu } from './izgaraKlavyesi.ts';

// Kısıt grafı: Avustralya'nın bölgeleri yaklaşık yerlerinde daireler, komşular çizgiyle bağlı.
// Atanan renk dairenin dolgusudur. Sağda atama sırası durur: geri dönüşte o satırın rengi silinir.
// Renk kodu yalnızca renkle değil, dairenin altındaki küçük harfle de okunur.
export const SAHNE = { genislik: 560, yukseklik: 336 } as const;
export const YARICAP = 22;
export const YER: Readonly<Record<Bolge, { x: number; y: number }>> = {
  WA: { x: 92, y: 160 },
  NT: { x: 208, y: 78 },
  SA: { x: 228, y: 182 },
  Q: { x: 338, y: 86 },
  NSW: { x: 360, y: 192 },
  V: { x: 288, y: 254 },
  T: { x: 312, y: 306 },
};
export const BOYALAR = [RENK.rota, RENK.gol, RENK.pirinc, '#6f8f5a'] as const;
export const LISTE = { x: 440, y: 52, satir: 36 } as const;

const sayiOf = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const yaziOf = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

interface Props {
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  // Telefonda sahne yarıya yakın küçülür; yazılar okunur boyda kalsın diye büyür.
  readonly dar?: boolean;
  // Kalem varsa bölgeler dokunulabilir: dokunulan bölgenin adı onBoya ile gider.
  readonly kalem?: string | null;
  readonly onBoya?: ((id: string) => void) | undefined;
}

// Renk adlarının baş harfleri, metin dosyasındaki etiketlerden: k, m, s, y gibi.
const harfOf = (etiketler: Readonly<Record<string, string>>, r: number) => (etiketler[`r${r}`] ?? '').slice(0, 1);

export default function HaritaSahnesi({ frame, baslik, etiketler, dar = false, kalem = null, onBoya }: Props) {
  const dokunur = Boolean(kalem && onBoya);
  const ek = dar ? ' dar' : '';
  return (
    <svg viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`} role={dokunur ? 'group' : 'img'} aria-label={baslik} className="harita-sahnesi">
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      {KOMSULAR.map(([a, b]) => {
        const d = yaziOf(frame[`k-${a}-${b}`]?.['d']);
        return (
          <line
            key={`${a}-${b}`}
            x1={YER[a].x}
            y1={YER[a].y}
            x2={YER[b].x}
            y2={YER[b].y}
            stroke={d === 'catisma' ? RENK.rota : RENK.murekkep}
            strokeWidth={d === 'catisma' ? 4 : d === 'vurgu' ? 3 : 1.6}
            strokeDasharray={d === 'catisma' ? '7 5' : undefined}
            opacity={d === 'normal' || d === '' ? 0.55 : 1}
          />
        );
      })}
      {BOLGELER.map((b) => {
        const e = frame[`b-${b}`];
        const r = Math.round(sayiOf(e?.['r'], -1));
        const d = yaziOf(e?.['d']);
        const { x, y } = YER[b];
        return (
          <g
            key={b}
            className={dokunur ? 'harita-bolgesi dokunur' : 'harita-bolgesi'}
            onClick={dokunur ? () => onBoya?.(b) : undefined}
            {...(dokunur ? { role: 'button', tabIndex: 0, 'aria-label': b, onKeyDown: dugmeTusu(() => onBoya?.(b)) } : {})}
          >
            {(d === 'simdi' || d === 'catisma') && (
              <circle cx={x} cy={y} r={YARICAP + 6} fill="none" stroke={RENK.rota} strokeWidth={2.5} strokeDasharray={d === 'catisma' ? '4 3' : undefined} />
            )}
            <circle cx={x} cy={y} r={YARICAP} fill={r >= 0 ? (BOYALAR[r] ?? RENK.levha) : RENK.levha} stroke={RENK.murekkep} strokeWidth={2} />
            <text x={x} y={y + (dar ? 6 : 5)} textAnchor="middle" className={`harita-ad${ek}`}>
              {b}
            </text>
          </g>
        );
      })}

      <text x={LISTE.x} y={LISTE.y - 18} className={`harita-baslik${ek}`}>
        {etiketler['sira'] ?? ''}
      </text>
      {BOLGELER.map((_, i) => {
        const s = frame[`s-${i}`];
        if (!s) return null;
        const b = yaziOf(s['b']);
        const r = Math.round(sayiOf(s['r'], -1));
        const d = yaziOf(s['d']);
        const y = LISTE.y + i * LISTE.satir;
        return (
          <g key={`s-${i}`}>
            {(d === 'simdi' || d === 'catisma') && (
              <rect x={LISTE.x - 6} y={y - 14} width={112} height={28} rx={6} fill="none" stroke={RENK.rota} strokeWidth={2} strokeDasharray={d === 'catisma' ? '4 3' : undefined} />
            )}
            <text x={LISTE.x} y={y + 5} className={`harita-sira${ek}`}>
              {i + 1}
            </text>
            <text x={LISTE.x + 18} y={y + 5} className={`harita-sira${ek}`}>
              {b}
            </text>
            <rect x={LISTE.x + 64} y={y - 9} width={18} height={18} rx={4} fill={r >= 0 ? (BOYALAR[r] ?? RENK.levha) : RENK.levha} stroke={RENK.murekkep} strokeWidth={1.5} />
            <text x={LISTE.x + 88} y={y + 5} className={`harita-sira${ek}`}>
              {r >= 0 ? harfOf(etiketler, r) : '·'}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
