"""Üretici modeller ünitesinin test referansı: sitenin hesaplarının NumPy, scikit-learn ve PyTorch karşılığı.
Karar kaydı 009, bölüm 5.

Kullanım: python scripts/uretici_referans.py
Gereken paketler: numpy, torch, scikit-learn. Çıktı: tests/veri/uretici-referans.json. CI yalnızca JSON'u okur.
"""

import base64
import json
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from sklearn.decomposition import PCA
from sklearn.neural_network import BernoulliRBM

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
from uretici_egit import AE, VAE, Ayirici, Kucuk, Uretici, gibbs, sigmoid  # noqa: E402

torch.set_default_dtype(torch.float64)
LIB = KOK / "src" / "lib"


def oku(ad):
    return json.loads((LIB / f"uretici-{ad}.json").read_text(encoding="utf-8"))


def toplamlar(v):
    v = np.asarray(v, dtype=np.float64).reshape(-1)
    i = np.arange(len(v)) % 97 + 1
    return [float(v.sum()), float((v * v).sum()), float((v * i).sum())]


def yukle(model, agirlik):
    sd = model.state_dict()
    model.load_state_dict({k: torch.tensor(agirlik[k]).reshape(sd[k].shape) for k in sd})
    return model.eval()


VERI = oku("veri")
ORNEK = np.frombuffer(base64.b64decode(VERI["ornekler"]), np.uint8).reshape(-1, 256) / 255.0
# Testlerde kullanılan rakamlar: her rakamın ilk örneği ve 7'nin dördüncüsü.
SECILEN = [r * 10 for r in range(10)] + [73]


def t(x):
    return torch.tensor(np.asarray(x, dtype=np.float64))


def autoencoder():
    sonuc = {}
    with torch.no_grad():
        for ad, d in (("ae2", 2), ("ae16", 16), ("dae", 16)):
            m = yukle(AE(d), oku(ad)["agirlik"])
            sonuc[ad] = [{"ornek": i, "kod": m.kodla(t(ORNEK[i])).tolist(), "cikti": toplamlar(m(t(ORNEK[i])))} for i in SECILEN]
        m = yukle(AE(2), oku("ae2")["agirlik"])
        sonuc["coz"] = [{"z": z, "cikti": toplamlar(m.coz(t(z)))} for z in ([0.0, 0.0], [-6.5, 4.0], [2.5, -1.0])]
    return sonuc


def pca():
    """scikit-learn'ün PCA'sı eğitim kümesinde değil, sitenin bileşenleriyle kurulur: bileşenler ve ortalama yüklenir,
    transform ve inverse_transform çağrılır."""
    sonuc = []
    for k in (2, 16):
        p = PCA(n_components=k)
        p.components_ = np.array(VERI["pcaBilesen"]).reshape(16, 256)[:k]
        p.mean_ = np.array(VERI["pcaOrtalama"])
        p.n_features_in_ = 256
        p.whiten = False
        p.explained_variance_ = np.ones(k)
        for i in SECILEN[:4]:
            z = p.transform(ORNEK[i : i + 1])
            sonuc.append({"k": k, "ornek": i, "z": z[0].tolist(), "cikti": toplamlar(p.inverse_transform(z))})
    return sonuc


def vae():
    m = yukle(VAE(), oku("vae")["agirlik"])
    rng = np.random.RandomState(3)
    sonuc = []
    with torch.no_grad():
        for i in SECILEN[:5]:
            x = t(ORNEK[i])
            mu, logvar = m.kodla(x)
            eps = rng.randn(2)
            z = mu + torch.exp(0.5 * logvar) * t(eps)
            p = m.coz(z)
            sonuc.append(
                {
                    "ornek": i,
                    "eps": eps.tolist(),
                    "mu": mu.tolist(),
                    "logvar": logvar.tolist(),
                    "z": z.tolist(),
                    "cikti": toplamlar(p),
                    "kl": float(-0.5 * (1 + logvar - mu**2 - logvar.exp()).sum()),
                    "yeniden": float(F.binary_cross_entropy(p, x, reduction="sum")),
                }
            )
    return sonuc


def rbm():
    r = oku("rbm")
    W, b, c = np.array(r["W"]).reshape(r["gizli"], 256), np.array(r["b"]), np.array(r["c"])
    s = BernoulliRBM(n_components=r["gizli"])
    s.components_, s.intercept_hidden_, s.intercept_visible_ = W, c, b
    sonuc = {"olasilik": [], "cd": [], "gibbs": []}
    for i in SECILEN[:5]:
        v = (ORNEK[i] >= 0.5).astype(np.float64)
        ph = s.transform(v[None])[0]
        pv = sigmoid(ph @ W + b)
        serbest = float(-(b @ v) - np.logaddexp(0, W @ v + c).sum())
        sonuc["olasilik"].append({"ornek": i, "gizli": toplamlar(ph), "gorunur": toplamlar(pv), "serbest": serbest})
    # CD-1 ve Gibbs zinciri, verilen düzgün sayılarla. NumPy'ın sırası sitenin sırasıyla aynıdır: önce gizli, sonra
    # görünür birimler için sayı çekilir.
    for i, tohum in ((30, 1), (70, 2)):
        rng = np.random.RandomState(tohum)
        u = rng.rand(64 + 256)
        v0 = (ORNEK[i] >= 0.5).astype(np.float64)
        ph0 = sigmoid(W @ v0 + c)
        h0 = (u[:64] < ph0).astype(np.float64)
        pv1 = sigmoid(h0 @ W + b)
        v1 = (u[64:] < pv1).astype(np.float64)
        ph1 = sigmoid(W @ v1 + c)
        dW = np.outer(ph0, v0) - np.outer(ph1, v1)
        sonuc["cd"].append({"ornek": i, "u": u.tolist(), "h0": h0.tolist(), "v1": toplamlar(v1), "dW": toplamlar(dW), "db": toplamlar(v0 - v1), "dc": toplamlar(ph0 - ph1)})
    for adim, tohum in ((1, 3), (5, 4)):
        rng = np.random.RandomState(tohum)
        u = rng.rand(adim * (64 + 256) + 256)
        v0 = (u[:256] < 0.5).astype(np.float64)

        class Liste:
            def __init__(self, sayilar):
                self.sayilar, self.k = sayilar, 0

            def rand(self, n):
                s = self.sayilar[self.k : self.k + n]
                self.k += n
                return s

        v, pv = gibbs(W, b, c, v0, Liste(u[256:]), adim)
        sonuc["gibbs"].append({"adim": adim, "u": u.tolist(), "v": toplamlar(v), "pv": toplamlar(pv)})
    return sonuc


def dbn():
    r, d = oku("rbm"), oku("dbn")
    W1, b1 = np.array(r["W"]).reshape(r["gizli"], 256), np.array(r["b"])
    W2, b2, c2 = np.array(d["W"]).reshape(d["gizli"], r["gizli"] + 10), np.array(d["b"]), np.array(d["c"])
    sonuc = []
    for rakam, adim, tohum in ((2, 3, 5), (7, 10, 6)):
        rng = np.random.RandomState(tohum)
        n = r["gizli"] + adim * (d["gizli"] + r["gizli"] + 10)
        u = rng.rand(n)
        etiket = np.eye(10)[rakam]
        v = np.concatenate([(u[: r["gizli"]] < 0.5).astype(np.float64), etiket])
        kalan = u[r["gizli"] :]
        k = 0
        for _ in range(adim):
            h = (kalan[k : k + d["gizli"]] < sigmoid(W2 @ v + c2)).astype(np.float64)
            k += d["gizli"]
            pv = sigmoid(h @ W2 + b2)
            v = (kalan[k : k + len(b2)] < pv).astype(np.float64)
            k += len(b2)
            v[-10:] = etiket
        goruntu = sigmoid(pv[: r["gizli"]] @ W1 + b1)
        sonuc.append({"rakam": rakam, "adim": adim, "u": u.tolist(), "goruntu": toplamlar(goruntu)})
    return sonuc


def gan():
    G = yukle(Uretici(), oku("gan-uretici")["agirlik"])
    D = yukle(Ayirici(), oku("gan-ayirici")["agirlik"])
    rng = np.random.RandomState(8)
    sonuc = {"uretici": [], "ayirici": [], "turev": []}
    with torch.no_grad():
        for _ in range(3):
            z = rng.randn(8)
            x = G(t(z))
            sonuc["uretici"].append({"z": z.tolist(), "cikti": toplamlar(x), "ayirici": float(D(x))})
        for i in SECILEN[:4]:
            sonuc["ayirici"].append({"ornek": i, "l": float(D(t(ORNEK[i])))})
    # Üretici kaybının ayırıcının sigmoid'den önceki çıktısına göre türevi, autograd ile.
    for l in (-6.0, -1.0, 0.0, 2.0):
        lt = t(l).requires_grad_(True)
        doyan = torch.autograd.grad(-F.binary_cross_entropy_with_logits(lt, t(0.0)), lt)[0]
        lt = t(l).requires_grad_(True)
        doymayan = torch.autograd.grad(F.binary_cross_entropy_with_logits(lt, t(1.0)), lt)[0]
        sonuc["turev"].append({"l": l, "doyan": float(doyan), "doymayan": float(doymayan)})
    return sonuc


def duzlem():
    sonuc = []
    rng = np.random.RandomState(9)
    for ad in ("dengeli", "dengesiz", "wgan"):
        a = oku(f"duzlem-{ad}")["anlar"][-1]
        G, D = yukle(Kucuk(2, 2), a["G"]), yukle(Kucuk(2, 1), a["D"])
        with torch.no_grad():
            for _ in range(2):
                z = rng.randn(2)
                x = G(t(z))
                sonuc.append({"yontem": ad, "z": z.tolist(), "nokta": x.tolist(), "ayirici": float(D(x))})
    return sonuc


if __name__ == "__main__":
    ref = {"autoencoder": autoencoder(), "pca": pca(), "vae": vae(), "rbm": rbm(), "dbn": dbn(), "gan": gan(), "duzlem": duzlem()}
    yol = KOK / "tests/veri/uretici-referans.json"
    yol.write_text(json.dumps(ref, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{yol.name}: {yol.stat().st_size // 1024} KB")
