// Simetrik bir 2 × 2 matris [[a, s], [s, d]]: özdeğerleri her zaman gerçek, özvektörleri birbirine dik.
// Özdeğer konusu ve PCA kullanır; PCA'da matris kovaryans matrisidir.
export function ozdegerler(a: number, s: number, d: number) {
  const orta = (a + d) / 2;
  const fark = Math.sqrt(((a - d) / 2) ** 2 + s ** 2);
  const l1 = orta + fark;
  const l2 = orta - fark;
  // l1'in özvektörü; s sıfırsa eksenlerden biri. Yönü sağ yarıya bakacak şekilde seçilir.
  let e1: [number, number];
  if (Math.abs(s) > 1e-12) e1 = [l1 - d, s];
  else e1 = a >= d ? [1, 0] : [0, 1];
  const boy = Math.hypot(e1[0], e1[1]);
  e1 = [e1[0] / boy, e1[1] / boy];
  if (e1[0] < 0 || (e1[0] === 0 && e1[1] < 0)) e1 = [-e1[0], -e1[1]];
  const e2: [number, number] = [-e1[1], e1[0]];
  return { l1, l2, e1, e2 };
}
