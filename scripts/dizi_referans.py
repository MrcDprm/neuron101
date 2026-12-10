"""Diziler ünitesinin test referansı: sitenin hesaplarının NumPy, tiktoken, scikit-learn ve PyTorch karşılığı.

Kullanım: python scripts/dizi_referans.py
Gereken paketler: numpy, torch, tiktoken, scikit-learn. Çıktı: tests/veri/dizi-referans.json. CI yalnızca JSON'u okur.
"""

import json
import sys
from pathlib import Path

import numpy as np
import tiktoken
import torch
import torch.nn as nn
import torch.nn.functional as F
from numpy.lib.stride_tricks import sliding_window_view
from sklearn.decomposition import PCA

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
from dizi_egit import Ceviri, Hatirlama, RnnDil, TransformerDil, konum_kodu  # noqa: E402

torch.set_default_dtype(torch.float64)
LIB = KOK / "src" / "lib"


def oku(ad):
    return json.loads((LIB / f"dizi-{ad}.json").read_text(encoding="utf-8"))


VERI = oku("veri")
SOZLUK = VERI["sozluk"]
GPT2_DESEN = r"""'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+"""


def toplamlar(v):
    v = np.asarray(v, dtype=np.float64).reshape(-1)
    i = np.arange(len(v)) % 97 + 1
    return [float(v.sum()), float((v * v).sum()), float((v * i).sum())]


def yukle(model, agirlik):
    sd = model.state_dict()
    model.load_state_dict({k: torch.tensor(agirlik[k]).reshape(sd[k].shape) for k in sd})
    return model


def kimlik(dil, kelimeler):
    return [SOZLUK[dil].index(k) for k in kelimeler]


# --- Kayan pencere ---


def pencere_ref():
    seri = np.array(VERI["seri"])
    r = []
    for boy, adim, ufuk in [(7, 1, 1), (30, 7, 3), (14, 14, 7), (60, 1, 1)]:
        p = sliding_window_view(seri, boy + ufuk)[::adim]
        r.append({"boy": boy, "adim": adim, "ufuk": ufuk, "adet": len(p), "girdi": toplamlar(p[:, :boy]), "hedef": toplamlar(p[:, boy:])})
    return r


# --- BPE ---


def bpe_egit(metin, adet):
    """minbpe'deki RegexTokenizer'ın eğitimiyle aynı: en sık çift, eşitlikte ilk görülen."""
    import regex

    parcalar = [list(p.encode("utf-8")) for p in regex.findall(GPT2_DESEN, metin)]
    birlesmeler = []
    for k in range(adet):
        sayim = {}
        for p in parcalar:
            for a, b in zip(p, p[1:]):
                sayim[(a, b)] = sayim.get((a, b), 0) + 1
        if not sayim:
            break
        cift = max(sayim, key=sayim.get)
        yeni = 256 + k
        birlesmeler.append([cift[0], cift[1], yeni, sayim[cift]])
        sonraki = []
        for p in parcalar:
            q, i = [], 0
            while i < len(p):
                if i < len(p) - 1 and (p[i], p[i + 1]) == cift:
                    q.append(yeni)
                    i += 2
                else:
                    q.append(p[i])
                    i += 1
            sonraki.append(q)
        parcalar = sonraki
    return birlesmeler


def bpe_ref():
    r = {}
    for dil in ("tr", "en"):
        birlesmeler = bpe_egit(VERI["bpe"][dil], 120)
        baytlar = {i: bytes([i]) for i in range(256)}
        for a, b, yeni, _ in birlesmeler:
            baytlar[yeni] = baytlar[a] + baytlar[b]
        sira = {v: k for k, v in baytlar.items()}
        tekil = len(sira) == len(baytlar)
        cumleler = [" ".join(VERI["ornekler"][i][dil]) for i in range(len(VERI["ornekler"]))]
        kodlar = None
        if tekil:
            enc = tiktoken.Encoding(name=f"neuron101-{dil}", pat_str=GPT2_DESEN, mergeable_ranks={v: k for k, v in baytlar.items()}, special_tokens={})
            kodlar = [enc.encode(c) for c in cumleler]
        r[dil] = {"birlesmeler": birlesmeler, "tekil": tekil, "cumleler": cumleler, "kodlar": kodlar}
    return r


def gercek_tokenizer():
    """Gerçek tokenizer'larda aynı cümlenin token sayısı. İlk kullanımda tiktoken sözlüğü indirir."""
    r = []
    for o in VERI["ornekler"]:
        tr, en = " ".join(o["tr"]), " ".join(o["en"])
        satir = {"tr": tr, "en": en}
        for ad in ("gpt2", "o200k_base"):
            enc = tiktoken.get_encoding(ad)
            satir[ad] = [len(enc.encode(tr)), len(enc.encode(en))]
        r.append(satir)
    return r


# --- Gömmeler ---


def gomme_ref():
    g = oku("gomme")
    r = {}
    ornek = {"tr": (["kedi", "süt", "içti"], [("kediler", "kedi", "köpek"), ("içti", "içer", "yer")]), "en": (["cat", "milk", "drank"], [("cats", "cat", "dog"), ("drank", "drinks", "eats")])}
    for dil in ("tr", "en"):
        V = np.array(g[dil]["vektor"]).reshape(len(SOZLUK[dil]), -1)
        N = V / np.linalg.norm(V, axis=1, keepdims=True)
        kelimeler, benzetmeler = ornek[dil]
        komsu = []
        for k in kelimeler:
            i = SOZLUK[dil].index(k)
            b = N @ N[i]
            b[i] = -np.inf
            sira = np.argsort(-b, kind="stable")[:5]
            komsu.append({"kelime": i, "komsu": sira.tolist(), "benzerlik": b[sira].tolist()})
        benz = []
        for a, b_, c in benzetmeler:
            ia, ib, ic = (SOZLUK[dil].index(x) for x in (a, b_, c))
            q = N[ia] - N[ib] + N[ic]
            s = N @ q / np.linalg.norm(q)
            s[[ia, ib, ic]] = -np.inf
            sira = np.argsort(-s, kind="stable")[:3]
            benz.append({"abc": [ia, ib, ic], "komsu": sira.tolist(), "benzerlik": s[sira].tolist()})
        alt = list(range(0, 40))
        pca = PCA(n_components=2).fit(V[alt])
        r[dil] = {"komsu": komsu, "benzetme": benz, "pcaAlt": alt, "izdusum": pca.transform(V[alt]).tolist(), "aciklanan": pca.explained_variance_ratio_.tolist()}
    return r


# --- RNN dil modeli ---


def rnn_ref():
    a = oku("rnn")
    r = {}
    for dil in ("tr", "en"):
        m = yukle(RnnDil(len(SOZLUK[dil])), a[dil]["agirlik"])
        ids = kimlik(dil, [".", *VERI["ornekler"][3][dil][:-1]])
        with torch.no_grad():
            y, _ = m.rnn(m.gomme(torch.tensor([ids])))
            p = F.softmax(m.cikis(y), -1)[0]
        r[dil] = {"ids": ids, "h": toplamlar(y[0].numpy()), "p": toplamlar(p.numpy()), "enOlasi": p.argmax(-1).tolist()}
    return r


# --- Hatırlama ---


def hatirlama_ref():
    a = oku("hatirlama")
    H = a["gizli"]
    gurultu = np.array(a["gurultu"]).reshape(-1, 4)
    r = []
    for tur in ("rnn", "lstm", "gru"):
        m = yukle(Hatirlama(tur), a["agirlik"][tur])
        for hedef, gecikme, olcek in [(2, 4, 1.0), (0, 12, 1.0), (3, 20, 1.0), (1, 8, 1.6), (2, 8, 0.6)]:
            if tur != "rnn" and olcek != 1.0:
                continue
            x = np.zeros((gecikme + 2, 5))
            x[0, hedef] = 1
            x[1 : gecikme + 1, :4] = gurultu[:gecikme]
            x[-1, 4] = 1
            xt = torch.tensor(x)
            # Hücre hücre açılır: her adımın gizli durumunun gradyanı alınabilsin.
            p = {k.replace("_l0", ""): v.clone() for k, v in m.ag.state_dict().items()}
            if tur == "rnn":
                p["weight_hh"] = p["weight_hh"] * olcek
            hucre = {"rnn": nn.RNNCell(5, H), "lstm": nn.LSTMCell(5, H), "gru": nn.GRUCell(5, H)}[tur]
            hucre.load_state_dict(p)
            h, c = torch.zeros(1, H), torch.zeros(1, H)
            hs, cs = [], []
            for t in range(len(x)):
                if tur == "lstm":
                    h, c = hucre(xt[t : t + 1], (h, c))
                    c.retain_grad()
                    cs.append(c)
                else:
                    h = hucre(xt[t : t + 1], h)
                h.retain_grad()
                hs.append(h)
            logit = m.cikis(h)[0]
            kayip = F.cross_entropy(logit[None], torch.tensor([hedef]))
            kayip.backward()
            satir = {
                "tur": tur,
                "hedef": hedef,
                "gecikme": gecikme,
                "olcek": olcek,
                "logit": logit.tolist(),
                "h": toplamlar(torch.cat(hs).detach().numpy()),
                "dhNorm": [float(v.grad.norm()) for v in hs],
                # Normlar yönü görmez: ilk ve ortadaki adımın gradyanı tam vektör olarak da yazılır.
                "dhIlk": hs[0].grad[0].tolist(),
                "dhOrta": hs[len(hs) // 2].grad[0].tolist(),
            }
            if tur == "lstm":
                satir["dcNorm"] = [float(v.grad.norm()) for v in cs]
                satir["dcIlk"] = cs[0].grad[0].tolist()
                satir["c"] = toplamlar(torch.cat(cs).detach().numpy())
            r.append(satir)
    return r


# --- Çeviri ---


def ceviri_ref():
    r = {}
    nokta = SOZLUK["en"].index(".")
    for ad, dikkat in (("dikkatsiz", False), ("dikkatli", True)):
        m = yukle(Ceviri(dikkat), oku(f"ceviri-{ad}"))
        sonuc = []
        for o in VERI["ornekler"]:
            ids = kimlik("tr", o["tr"])
            with torch.no_grad():
                kod, s = m.kod(torch.tensor([ids]))
                y, cikti, ps, aa = torch.tensor([nokta]), [], [], []
                for _ in range(30):
                    out, s, a = m.coz.adim(y, s, kod)
                    p = F.softmax(out, -1)[0]
                    y = p.argmax(-1, keepdim=True)
                    cikti.append(int(y))
                    ps.append(p.numpy())
                    if a is not None:
                        aa.append(a[0].numpy())
                    if cikti[-1] == nokta:
                        break
            sonuc.append({"ids": ids, "cikti": cikti, "p": toplamlar(np.array(ps)), "dikkat": toplamlar(np.array(aa)) if aa else None, "kod": toplamlar(kod[0].numpy())})
        r[ad] = sonuc
    return r


# --- Transformer ---


def transformer_ref():
    a = oku("transformer")
    r = {}
    for dil in ("tr", "en"):
        m = yukle(TransformerDil(len(SOZLUK[dil])), a[dil]["agirlik"])
        ids = kimlik(dil, [".", *VERI["ornekler"][4][dil][:-1]])
        x = torch.tensor([ids])
        n = len(ids)
        with torch.no_grad():
            logit = m(x)[0]
            h0 = m.gomme(x) + m.konum[:n]
            b0 = m.bloklar[0]
            ln1 = b0.norm1(h0)
            _, agirlik = b0.self_attn(ln1, ln1, ln1, attn_mask=nn.Transformer.generate_square_subsequent_mask(n), need_weights=True, average_attn_weights=False)
            _, maskesiz = b0.self_attn(ln1, ln1, ln1, need_weights=True, average_attn_weights=False)
            blok0 = b0(h0, src_mask=nn.Transformer.generate_square_subsequent_mask(n), is_causal=True)
            # scaled_dot_product_attention ile ilk baş: Q, K, V in_proj'un dilimleri.
            W, B = b0.self_attn.in_proj_weight, b0.self_attn.in_proj_bias
            q, k, v = (ln1 @ W[i * 16 : (i + 1) * 16].T + B[i * 16 : (i + 1) * 16] for i in range(3))
            sdpa = F.scaled_dot_product_attention(q[:, :, :8], k[:, :, :8], v[:, :, :8], is_causal=True)
            # Konum kodsuz: aynı model, gömme tek başına.
            h = m.gomme(x)
            for b in m.bloklar:
                h = b(h, src_mask=nn.Transformer.generate_square_subsequent_mask(n), is_causal=True)
            konumsuz = m.cikis(m.son(h))[0]
        r[dil] = {
            "ids": ids,
            "logit": toplamlar(logit.numpy()),
            "sonLogit": logit[-1].tolist(),
            "blok0": toplamlar(blok0[0].numpy()),
            "dikkat": toplamlar(agirlik[0].numpy()),
            "maskesiz": toplamlar(maskesiz[0].numpy()),
            "sdpa": toplamlar(sdpa[0].numpy()),
            "konumsuz": toplamlar(konumsuz.numpy()),
            "konum": toplamlar(konum_kodu(n, 16).numpy()),
        }
    # Örnekleme: sıcaklık ve top-k'dan sonraki olasılıklar.
    logit = torch.tensor(r["tr"]["sonLogit"])
    ornek = []
    for T, k in [(1.0, 0), (0.5, 0), (2.0, 5), (0.8, 3)]:
        p = F.softmax(logit / T, -1)
        if k:
            deger, sira = torch.topk(p, k)
            q = torch.zeros_like(p)
            q[sira] = deger
            p = q / q.sum()
        ornek.append({"sicaklik": T, "k": k, "p": p.tolist()})
    r["ornekleme"] = ornek
    return r


if __name__ == "__main__":
    ref = {
        "pencere": pencere_ref(),
        "bpe": bpe_ref(),
        "gomme": gomme_ref(),
        "rnn": rnn_ref(),
        "hatirlama": hatirlama_ref(),
        "ceviri": ceviri_ref(),
        "transformer": transformer_ref(),
    }
    if "--gercek" in sys.argv:
        ref["gercekTokenizer"] = gercek_tokenizer()
    else:
        eski = KOK / "tests" / "veri" / "dizi-referans.json"
        if eski.exists():
            onceki = json.loads(eski.read_text(encoding="utf-8")).get("gercekTokenizer")
            if onceki:
                ref["gercekTokenizer"] = onceki
    (KOK / "tests" / "veri" / "dizi-referans.json").write_text(json.dumps(ref, ensure_ascii=False) + "\n", encoding="utf-8")
    print("tamam")
