import { sec, sicaklikla, topK } from './dizi.ts';
import { tohumluUretec } from './rastgele.ts';
import { al, carp, gommeSatiri, type Agirlik } from './yinelemeli.ts';

// GPT-2 düzeninde küçük transformer dil modeli: gömme artı sinüslü konum kodu, iki blok, sonda katman
// normalleştirmesi ve çıktı katmanı. Her blok nn.TransformerEncoderLayer'ın norm_first=True hali:
// x = x + dikkat(LN1(x)), x = x + FF(LN2(x)), FF = W2 ReLU(W1 x + b1) + b2. Dikkat nedensel maskelidir: her token
// yalnızca kendisine ve öncekilere bakar. Testte PyTorch'un aynı katmanıyla 1e-9 içinde aynıdır.

export const LN_EPS = 1e-5;

export interface TransformerYapisi {
  readonly d: number;
  readonly bas: number;
  readonly blok: number;
  readonly ff: number;
}

// Sinüslü konum kodu: konum p, boyut 2i için sin(p / 10000^(2i/d)), 2i + 1 için cos.
export function konumKodu(n: number, d: number): number[][] {
  return Array.from({ length: n }, (_, p) =>
    Array.from({ length: d }, (_, j) => {
      const aci = p * Math.exp((j - (j % 2)) * (-Math.log(10000) / d));
      return j % 2 === 0 ? Math.sin(aci) : Math.cos(aci);
    }),
  );
}

// Katman normalleştirmesi: ortalama çıkarılır, sapmaya bölünür; sapma n'ye bölünerek bulunur. Sonra w ile
// çarpılıp b eklenir.
export function katmanNorm(x: readonly number[], w: readonly number[], b: readonly number[]): number[] {
  const n = x.length;
  const ort = x.reduce((t, v) => t + v, 0) / n;
  const vr = x.reduce((t, v) => t + (v - ort) ** 2, 0) / n;
  return x.map((v, k) => ((v - ort) / Math.sqrt(vr + LN_EPS)) * w[k]! + b[k]!);
}

export interface BasSonucu {
  readonly q: readonly (readonly number[])[];
  readonly k: readonly (readonly number[])[];
  readonly v: readonly (readonly number[])[];
  // Ölçeklenmiş skorlar, maskeden önce: Q Kᵀ / √d_k.
  readonly skor: readonly (readonly number[])[];
  // Softmax'tan sonra; maskeli hücre 0.
  readonly agirlik: readonly (readonly number[])[];
  readonly cikti: readonly (readonly number[])[];
}

// Çok başlı dikkat. in_proj_weight'in ilk d satırı Q'nun, sonraki d satırı K'nin, son d satırı V'nin
// izdüşümüdür; baş h, bu vektörlerin [h·d_k, (h + 1)·d_k) dilimini kullanır. Başların çıktısı yan yana dizilip
// out_proj'dan geçer. maske kapalıysa her token bütün tokenlara bakar.
export function cokBasliDikkat(A: Agirlik, onek: string, x: readonly (readonly number[])[], bas: number, maske = true) {
  const d = x[0]!.length;
  const dk = d / bas;
  const W = al(A, `${onek}in_proj_weight`);
  const B = al(A, `${onek}in_proj_bias`);
  const qkv = x.map((r) => carp(W, r, B));
  const baslar: BasSonucu[] = [];
  for (let h = 0; h < bas; h++) {
    const q = qkv.map((r) => r.slice(h * dk, (h + 1) * dk));
    const k = qkv.map((r) => r.slice(d + h * dk, d + (h + 1) * dk));
    const v = qkv.map((r) => r.slice(2 * d + h * dk, 2 * d + (h + 1) * dk));
    const skor = q.map((qi) => k.map((kj) => qi.reduce((t, a, m) => t + a * kj[m]!, 0) / Math.sqrt(dk)));
    const agirlik = skor.map((satir, i) => {
      const gorunen = satir.map((s, j) => (!maske || j <= i ? s : -Infinity));
      const m = Math.max(...gorunen);
      const e = gorunen.map((s) => (s === -Infinity ? 0 : Math.exp(s - m)));
      const t = e.reduce((a, b) => a + b, 0);
      return e.map((z) => z / t);
    });
    const cikti = agirlik.map((satir) => Array.from({ length: dk }, (_, m) => satir.reduce((t, a, j) => t + a * v[j]![m]!, 0)));
    baslar.push({ q, k, v, skor, agirlik, cikti });
  }
  const birlesik = x.map((_, i) => baslar.flatMap((b) => b.cikti[i]!));
  const cikti = birlesik.map((r) => carp(al(A, `${onek}out_proj.weight`), r, al(A, `${onek}out_proj.bias`)));
  return { baslar, cikti };
}

export interface BlokSonucu {
  readonly ln1: readonly (readonly number[])[];
  readonly baslar: readonly BasSonucu[];
  readonly dikkat: readonly (readonly number[])[];
  readonly artik1: readonly (readonly number[])[];
  readonly ln2: readonly (readonly number[])[];
  readonly ff: readonly (readonly number[])[];
  readonly cikti: readonly (readonly number[])[];
}

export function blok(A: Agirlik, onek: string, x: readonly (readonly number[])[], bas: number, maske = true): BlokSonucu {
  const ln1 = x.map((r) => katmanNorm(r, al(A, `${onek}norm1.weight`), al(A, `${onek}norm1.bias`)));
  const da = cokBasliDikkat(A, `${onek}self_attn.`, ln1, bas, maske);
  const artik1 = x.map((r, i) => r.map((v, k) => v + da.cikti[i]![k]!));
  const ln2 = artik1.map((r) => katmanNorm(r, al(A, `${onek}norm2.weight`), al(A, `${onek}norm2.bias`)));
  const ff = ln2.map((r) =>
    carp(
      al(A, `${onek}linear2.weight`),
      carp(al(A, `${onek}linear1.weight`), r, al(A, `${onek}linear1.bias`)).map((v) => Math.max(0, v)),
      al(A, `${onek}linear2.bias`),
    ),
  );
  const cikti = artik1.map((r, i) => r.map((v, k) => v + ff[i]![k]!));
  return { ln1, baslar: da.baslar, dikkat: da.cikti, artik1, ln2, ff, cikti };
}

export interface ModelSonucu {
  readonly gomme: readonly (readonly number[])[];
  readonly girdi: readonly (readonly number[])[];
  readonly bloklar: readonly BlokSonucu[];
  readonly logit: readonly (readonly number[])[];
}

// konum false ise konum kodu eklenmez: model kelimelerin sırasını göremez.
export function ileri(A: Agirlik, y: TransformerYapisi, ids: readonly number[], secenek: { maske?: boolean; konum?: boolean } = {}): ModelSonucu {
  const { maske = true, konum = true } = secenek;
  const E = al(A, 'gomme.weight');
  const pe = konumKodu(ids.length, y.d);
  const gomme = ids.map((i) => gommeSatiri(E, i, y.d));
  const girdi = gomme.map((r, p) => (konum ? r.map((v, k) => v + pe[p]![k]!) : [...r]));
  const bloklar: BlokSonucu[] = [];
  let h: readonly (readonly number[])[] = girdi;
  for (let b = 0; b < y.blok; b++) {
    const s = blok(A, `bloklar.${b}.`, h, y.bas, maske);
    bloklar.push(s);
    h = s.cikti;
  }
  const logit = h.map((r) => carp(al(A, 'cikis.weight'), katmanNorm(r, al(A, 'son.weight'), al(A, 'son.bias')), al(A, 'cikis.bias')));
  return { gomme, girdi, bloklar, logit };
}

export interface UretimAdimi {
  // Sıcaklık ve top-k'dan sonraki olasılıklar, seçmek için çekilen sayı ve seçilen token.
  readonly p: readonly number[];
  readonly u: number;
  readonly secilen: number;
}

// Metin üretimi: her adımda bütün dizi modele girer, son konumun logitleri sıcaklık ve top-k'dan geçer, tohumlu
// üreteçten çekilen sayıyla bir token seçilir ve diziye eklenir. Dizi modelin en uzun bağlamını aşarsa baştan
// kırpılır.
export function metinUret(A: Agirlik, y: TransformerYapisi, baslangic: readonly number[], adet: number, sicaklik: number, k: number, tohum: number, enUzun: number) {
  const u = tohumluUretec(tohum);
  const dizi = [...baslangic];
  const adimlar: UretimAdimi[] = [];
  for (let n = 0; n < adet; n++) {
    const baglam = dizi.slice(-enUzun);
    const logit = ileri(A, y, baglam).logit.at(-1)!;
    const p = topK(sicaklikla(logit, sicaklik), k);
    const cekilen = u.sayi();
    const secilen = sec(p, cekilen);
    adimlar.push({ p, u: cekilen, secilen });
    dizi.push(secilen);
  }
  return { dizi, adimlar };
}
