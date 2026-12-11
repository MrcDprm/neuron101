import { useState, type KeyboardEvent } from 'react';

// Dokunulabilen ızgaralar için klavye: sahne odaklanınca ok tuşları bir imleci hücreden hücreye taşır, Enter ya da
// boşluk imlecin hücresinde fareyle dokunmanın yaptığını yapar. Ok tuşları ve boşluk oynatıcıya ulaşmaz; yoksa
// imleç taşınırken adım da değişir, boşluk oynatmayı başlatırdı. İmleç yalnızca klavyeyle görünür: fareyle ya da
// parmakla dokunulunca gizlenir. Gizliyken gelen ilk tuş yalnızca imleci gösterir, görünmeyen hücrede iş yapılmaz.
const YON: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

const sinirla = (v: number, ust: number) => Math.min(Math.max(v, 0), Math.max(ust - 1, 0));

export function useIzgaraKlavyesi(satir: number, sutun: number, etkin: (r: number, c: number) => void) {
  const [yer, setYer] = useState<readonly [number, number]>([0, 0]);
  const [gorunur, setGorunur] = useState(false);
  // Izgara küçülürse, örneğin labirent değişince, imleç yeni sınırların içinde kalır.
  const imlec = [sinirla(yer[0], satir), sinirla(yer[1], sutun)] as const;

  function tus(e: KeyboardEvent<SVGSVGElement>) {
    const d = YON[e.key];
    if (!d && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    setGorunur(true);
    if (!gorunur) return;
    // Art arda gelen tuşlar aynı çizimin içinde kalabilir; yeni yer bir önceki yerden hesaplanır.
    if (d) setYer(([r, c]) => [sinirla(sinirla(r, satir) + d[0], satir), sinirla(sinirla(c, sutun) + d[1], sutun)]);
    else etkin(imlec[0], imlec[1]);
  }

  return {
    imlec,
    gorunur,
    svg: { tabIndex: 0, onKeyDown: tus, onBlur: () => setGorunur(false), onPointerDownCapture: () => setGorunur(false) },
  };
}

// Tek tek dokunulan parçalar, harita bölgeleri ve veri noktaları, düğme gibi davranır: Tab ile gelinir, Enter ya da
// boşlukla dokunulur.
export const dugmeTusu = (etkin: () => void) => (e: KeyboardEvent<SVGGElement>) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  e.stopPropagation();
  etkin();
};
