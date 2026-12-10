"""Diziler ünitesinin verisi ve eğitimi. Karar kaydı 008.

Veri dizi_derlem.py'deki küçük dünyadan gelir: Türkçe ve İngilizce cümle çiftleri, hatırlama görevi ve sıcaklık
serisi. Hazır veri kümesi ya da hazır model indirilmez.

Eğitim PyTorch'la, float64'te, tek iş parçacığında ve sabit tohumla yapılır; betik her çalıştığında aynı sayıları
verir. Eğitimden sonra ağırlıklar dört ondalığa yuvarlanır; ölçümler yuvarlanmış ağırlıklarla yapılır, site de aynı
ağırlıkları kullanır. Modeller:
- skip-gram gömmeleri, her dil için;
- RNN dil modeli, her dil için;
- hatırlama görevinde RNN, LSTM ve GRU, birkaç gecikmede ayrı ayrı;
- Türkçeden İngilizceye çeviri: dikkatsiz ve dikkatli kodlayıcı ve çözücü;
- transformer dil modeli, her dil için.

Kullanım: python scripts/dizi_egit.py [veri gomme rnn hatirlama ceviri transformer]
Gereken paketler: torch. Çıktılar: src/lib/dizi-*.json
"""

import json
import math
import random
import sys
import time
from pathlib import Path

import torch
import torch.nn as nn
import torch.nn.functional as F

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
from dizi_derlem import BITIS, HEDEFLER, derlem, sicaklik, sozluk  # noqa: E402

torch.set_num_threads(1)
torch.set_default_dtype(torch.float64)

EGITIM = derlem(20000, 3)
DENEME = derlem(2000, 4)
SOZLUK = {"tr": sozluk([t for t, _ in EGITIM]), "en": sozluk([e for _, e in EGITIM])}
GOMME = 16  # kelime vektörlerinin boyu, bütün modellerde


def cumleler(dil, veri):
    return [t if dil == "tr" else e for t, e in veri]


def kimlik(dil):
    return {k: i for i, k in enumerate(SOZLUK[dil])}


# --- Ortak ---


def yuvarla(model, basamak=4):
    with torch.no_grad():
        for p in model.parameters():
            p.copy_(torch.round(p * 10**basamak) / 10**basamak)


def agirlik(model):
    return {k: [round(float(v), 4) for v in t.reshape(-1)] for k, t in model.state_dict().items()}


def yaz(ad, veri):
    (KOK / f"src/lib/dizi-{ad}.json").write_text(json.dumps(veri, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")


def yigin_uzunluga_gore(diziler, boy, rng):
    """Aynı uzunluktaki dizileri aynı yığına koyar: dolgu gerekmez."""
    gruplar = {}
    for d in diziler:
        gruplar.setdefault(len(d) if not isinstance(d, tuple) else (len(d[0]), len(d[1])), []).append(d)
    yiginlar = []
    for anahtar in sorted(gruplar):
        g = gruplar[anahtar]
        rng.shuffle(g)
        yiginlar += [g[i : i + boy] for i in range(0, len(g), boy)]
    rng.shuffle(yiginlar)
    return yiginlar


# --- Sahne verisi ---


def ornek_cumleler():
    """Sahnelerin cümleleri: deneme kümesinden farklı uzunlukta ve yapıda, tekrarsız."""
    secim, gorulen = [], set()
    istek = [
        lambda t, e: len(t) == 4,
        lambda t, e: len(t) == 5 and t[0] not in ("dün", "şimdi", "her"),
        lambda t, e: len(t) == 6 and t[0] == "dün",
        lambda t, e: "ve" in t and len(t) == 9,
        lambda t, e: "ve" in t and len(t) >= 11,
        lambda t, e: len(t) == 5 and t[0] not in ("dün", "şimdi", "her") and t[-2].endswith("ler") is False,
        lambda t, e: len(t) == 6 and t[0] not in ("dün", "şimdi", "her"),
        lambda t, e: "ve" in t and len(t) == 10,
    ]
    for kosul in istek:
        for t, e in DENEME:
            if kosul(t, e) and " ".join(t) not in gorulen:
                gorulen.add(" ".join(t))
                secim.append({"tr": t, "en": e})
                break
    return secim


def veri_bolumu():
    bpe = {dil: " ".join(" ".join(c[:-1]) + "." for c in cumleler(dil, DENEME[:200])) for dil in ("tr", "en")}
    yaz(
        "veri",
        {
            "sozluk": SOZLUK,
            "ornekler": ornek_cumleler(),
            "bpe": bpe,
            "seri": sicaklik(),
        },
    )
    print("veri", len(SOZLUK["tr"]), len(SOZLUK["en"]))


# --- Skip-gram ---


class SkipGram(nn.Module):
    def __init__(self, V):
        super().__init__()
        self.giris = nn.Embedding(V, GOMME)
        self.cikis = nn.Embedding(V, GOMME)
        nn.init.normal_(self.giris.weight, 0, 0.1)
        nn.init.normal_(self.cikis.weight, 0, 0.1)


def skipgram_ciftleri(dil, pencere=2):
    k = kimlik(dil)
    ciftler = []
    for c in cumleler(dil, EGITIM):
        ids = [k[w] for w in c if w != BITIS]
        for i, a in enumerate(ids):
            for j in range(max(0, i - pencere), min(len(ids), i + pencere + 1)):
                if j != i:
                    ciftler.append((a, ids[j]))
    return ciftler


def gomme_bolumu():
    sonuc = {}
    for dil in ("tr", "en"):
        torch.manual_seed(1)
        V = len(SOZLUK[dil])
        ciftler = torch.tensor(skipgram_ciftleri(dil))
        sayim = torch.bincount(ciftler[:, 0], minlength=V).double()
        dagilim = sayim**0.75
        dagilim /= dagilim.sum()
        m = SkipGram(V)
        opt = torch.optim.Adam(m.parameters(), lr=0.01)
        g = torch.Generator().manual_seed(1)
        NEG = 5
        for epok in range(4):
            sira = torch.randperm(len(ciftler), generator=g)
            for i in range(0, len(sira), 512):
                c = ciftler[sira[i : i + 512]]
                a, b = m.giris(c[:, 0]), m.cikis(c[:, 1])
                n = m.cikis(torch.multinomial(dagilim, len(c) * NEG, replacement=True, generator=g).view(len(c), NEG))
                kayip = -F.logsigmoid((a * b).sum(-1)).mean() - F.logsigmoid(-(n @ a.unsqueeze(-1)).squeeze(-1)).sum(-1).mean()
                opt.zero_grad()
                kayip.backward()
                opt.step()
        yuvarla(m)
        sonuc[dil] = {"vektor": [round(float(v), 4) for v in m.giris.weight.reshape(-1)]}
        print("gomme", dil, round(float(kayip), 4))
    yaz("gomme", sonuc)


# --- RNN dil modeli ---


class RnnDil(nn.Module):
    def __init__(self, V, H=16):
        super().__init__()
        self.gomme = nn.Embedding(V, GOMME)
        self.rnn = nn.RNN(GOMME, H, batch_first=True)
        self.cikis = nn.Linear(H, V)

    def forward(self, x):
        y, _ = self.rnn(self.gomme(x))
        return self.cikis(y)


def dil_verisi(dil, veri):
    """Girdi: nokta ve cümlenin noktasız hali; hedef: cümlenin kendisi. Cümle başı önceki cümlenin noktasıdır."""
    k = kimlik(dil)
    return [[k[BITIS]] + [k[w] for w in c] for c in cumleler(dil, veri)]


def dil_egit(model, dil, epok, lr, tohum):
    rng = random.Random(tohum)
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    diziler = dil_verisi(dil, EGITIM)
    for e in range(epok):
        toplam, n = 0.0, 0
        for y in yigin_uzunluga_gore(diziler, 32, rng):
            x = torch.tensor(y)
            cikti = model(x[:, :-1])
            kayip = F.cross_entropy(cikti.reshape(-1, cikti.shape[-1]), x[:, 1:].reshape(-1))
            opt.zero_grad()
            kayip.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            toplam, n = toplam + float(kayip), n + 1
        print(" ", dil, e, round(toplam / n, 4), flush=True)


def dil_olc(model, dil):
    """Deneme kümesinde sonraki kelimenin ortalama kaybı ve en olası kelimenin doğruluğu."""
    with torch.no_grad():
        kayip, dogru, n = 0.0, 0, 0
        for d in dil_verisi(dil, DENEME):
            x = torch.tensor([d])
            c = model(x[:, :-1])[0]
            kayip += float(F.cross_entropy(c, x[0, 1:], reduction="sum"))
            dogru += int((c.argmax(-1) == x[0, 1:]).sum())
            n += len(d) - 1
    return round(kayip / n, 4), round(dogru / n, 4)


def rnn_bolumu():
    sonuc = {}
    for dil in ("tr", "en"):
        torch.manual_seed(2)
        m = RnnDil(len(SOZLUK[dil]))
        dil_egit(m, dil, 6, 0.01, 2)
        yuvarla(m)
        kayip, dogruluk = dil_olc(m, dil)
        sonuc[dil] = {"agirlik": agirlik(m), "kayip": kayip, "dogruluk": dogruluk}
        print("rnn", dil, kayip, dogruluk)
    yaz("rnn", sonuc)


# --- Hatırlama ---

H_HAT = 16
SIGMA = 0.5
GECIKMELER = (1, 2, 4, 8, 16, 32)
GOSTERILEN = {"rnn": 4, "lstm": 16, "gru": 16}  # sahnede kullanılan modellerin eğitildiği gecikme


class Hatirlama(nn.Module):
    def __init__(self, tur):
        super().__init__()
        self.tur = tur
        self.ag = {"rnn": nn.RNN, "lstm": nn.LSTM, "gru": nn.GRU}[tur](5, H_HAT, batch_first=True)
        self.cikis = nn.Linear(H_HAT, len(HEDEFLER))
        if tur == "lstm":
            # Unutma kapısının sapması 1: başta hücre durumu korunur, Jozefowicz ve diğerleri 2015.
            with torch.no_grad():
                self.ag.bias_ih_l0[H_HAT : 2 * H_HAT] = 1.0

    def forward(self, x):
        y, _ = self.ag(x)
        return self.cikis(y[:, -1])


def hatirlama_yigini(g, gecikme, n):
    """İlk adım hedefin one-hot'u, sonra gecikme kadar aynı dört kanala gürültü, son adımda soru kanalı 1."""
    hedef = torch.randint(0, len(HEDEFLER), (n,), generator=g)
    x = torch.zeros(n, gecikme + 2, 5)
    x[torch.arange(n), 0, hedef] = 1.0
    x[:, 1 : gecikme + 1, :4] = SIGMA * torch.randn(n, gecikme, 4, generator=g)
    x[:, -1, 4] = 1.0
    return x, hedef


def hatirlama_egit(tur, gecikme):
    torch.manual_seed(0)
    m = Hatirlama(tur)
    opt = torch.optim.Adam(m.parameters(), lr=0.01)
    g = torch.Generator().manual_seed(0)
    for _ in range(3000):
        x, y = hatirlama_yigini(g, gecikme, 64)
        kayip = F.cross_entropy(m(x), y)
        opt.zero_grad()
        kayip.backward()
        nn.utils.clip_grad_norm_(m.parameters(), 1.0)
        opt.step()
    yuvarla(m)
    with torch.no_grad():
        x, y = hatirlama_yigini(torch.Generator().manual_seed(99), gecikme, 400)
        return m, round(float((m(x).argmax(1) == y).double().mean()), 4)


def hatirlama_bolumu():
    tablo = {t: [] for t in GOSTERILEN}
    modeller = {}
    for tur in GOSTERILEN:
        for L in GECIKMELER:
            t0 = time.time()
            m, d = hatirlama_egit(tur, L)
            tablo[tur].append(d)
            if L == GOSTERILEN[tur]:
                modeller[tur] = agirlik(m)
            print("hatirlama", tur, L, d, round(time.time() - t0), flush=True)
    # Sahnedeki dizinin gürültüsü: en uzun gecikme kadar, dört kanal.
    g = torch.Generator().manual_seed(5)
    gurultu = [round(float(v), 4) for v in (SIGMA * torch.randn(max(GECIKMELER), 4, generator=g)).reshape(-1)]
    yaz("hatirlama", {"gizli": H_HAT, "sigma": SIGMA, "gecikmeler": GECIKMELER, "egitim": GOSTERILEN, "tablo": tablo, "agirlik": modeller, "gurultu": gurultu})


# --- Çeviri ---

H_CEV = 32


class Kodlayici(nn.Module):
    def __init__(self, V):
        super().__init__()
        self.gomme = nn.Embedding(V, GOMME)
        self.gru = nn.GRU(GOMME, H_CEV, batch_first=True)

    def forward(self, x):
        y, h = self.gru(self.gomme(x))
        return y, h[0]


class Cozucu(nn.Module):
    """Dikkatsiz çözücü yalnızca kodlayıcının son durumuyla başlar. Dikkatli çözücü her adımda Bahdanau'nun toplamalı
    dikkatiyle kodlayıcının bütün durumlarına bakar: e_j = v · tanh(W s + U h_j), bağlam c = Σ a_j h_j."""

    def __init__(self, V, dikkat):
        super().__init__()
        self.dikkat = dikkat
        self.gomme = nn.Embedding(V, GOMME)
        if dikkat:
            self.W = nn.Linear(H_CEV, H_CEV, bias=False)
            self.U = nn.Linear(H_CEV, H_CEV)
            self.v = nn.Linear(H_CEV, 1, bias=False)
            self.gru = nn.GRUCell(GOMME + H_CEV, H_CEV)
            self.cikis = nn.Linear(2 * H_CEV, V)
        else:
            self.gru = nn.GRUCell(GOMME, H_CEV)
            self.cikis = nn.Linear(H_CEV, V)

    def adim(self, y, s, kod):
        if self.dikkat:
            skor = self.v(torch.tanh(self.W(s)[:, None] + self.U(kod))).squeeze(-1)
            a = F.softmax(skor, -1)
            c = (a[..., None] * kod).sum(1)
            s = self.gru(torch.cat([self.gomme(y), c], -1), s)
            return self.cikis(torch.cat([s, c], -1)), s, a
        s = self.gru(self.gomme(y), s)
        return self.cikis(s), s, None


class Ceviri(nn.Module):
    def __init__(self, dikkat):
        super().__init__()
        self.kod = Kodlayici(len(SOZLUK["tr"]))
        self.coz = Cozucu(len(SOZLUK["en"]), dikkat)

    def cevir(self, kaynak, en_cok=30):
        """Açgözlü çeviri. Çözücünün ilk girdisi İngilizce noktadır, cümle başı gibi."""
        nokta = SOZLUK["en"].index(BITIS)
        with torch.no_grad():
            kod, s = self.kod(torch.tensor([kaynak]))
            y, cikti = torch.tensor([nokta]), []
            for _ in range(en_cok):
                o, s, _ = self.coz.adim(y, s, kod)
                y = o.argmax(-1)
                cikti.append(int(y))
                if cikti[-1] == nokta:
                    break
        return cikti


def ceviri_bolumu():
    kt, ke = kimlik("tr"), kimlik("en")
    nokta = ke[BITIS]
    ciftler = [(tuple(kt[w] for w in t), tuple(ke[w] for w in e)) for t, e in EGITIM]
    sonuc = {}
    for ad, dikkat in (("dikkatsiz", False), ("dikkatli", True)):
        torch.manual_seed(3)
        m = Ceviri(dikkat)
        opt = torch.optim.Adam(m.parameters(), lr=0.005)
        rng = random.Random(3)
        for e in range(8):
            toplam, n = 0.0, 0
            for y in yigin_uzunluga_gore(ciftler, 32, rng):
                x = torch.tensor([a for a, _ in y])
                hedef = torch.tensor([b for _, b in y])
                kod, s = m.kod(x)
                onceki = torch.full((len(y),), nokta)
                kayip = 0.0
                # Öğretmen zorlaması: çözücüye her adımda doğru önceki kelime verilir.
                for j in range(hedef.shape[1]):
                    o, s, _ = m.coz.adim(onceki, s, kod)
                    kayip = kayip + F.cross_entropy(o, hedef[:, j])
                    onceki = hedef[:, j]
                kayip = kayip / hedef.shape[1]
                opt.zero_grad()
                kayip.backward()
                nn.utils.clip_grad_norm_(m.parameters(), 1.0)
                opt.step()
                toplam, n = toplam + float(kayip), n + 1
            print(" ", ad, e, round(toplam / n, 4), flush=True)
        yuvarla(m)
        dogruluk = {}
        for t, e in DENEME:
            d = dogruluk.setdefault(len(t), [0, 0])
            d[0] += m.cevir([kt[w] for w in t]) == [ke[w] for w in e]
            d[1] += 1
        sonuc[ad] = {"agirlik": agirlik(m), "dogruluk": {str(k): v for k, v in sorted(dogruluk.items())}}
        print("ceviri", ad, {k: round(a / b, 2) for k, (a, b) in sorted(dogruluk.items())})
    # Her model kendi dosyasında: kodlayıcı ve çözücü konusu dikkatsizi, dikkat konusu dikkatliyi yükler.
    for ad in sonuc:
        yaz(f"ceviri-{ad}", sonuc[ad]["agirlik"])
    yaz("ceviri", {"gizli": H_CEV, **{ad: {"dogruluk": v["dogruluk"]} for ad, v in sonuc.items()}})


# --- Transformer ---

D_MODEL, BAS, BLOK, FF = GOMME, 2, 2, 64
EN_UZUN = 24


def konum_kodu(n, d):
    """Vaswani ve diğerlerinin sinüslü konum kodlaması: çift boyutlarda sinüs, tek boyutlarda kosinüs."""
    pe = torch.zeros(n, d)
    konum = torch.arange(n, dtype=torch.float64)[:, None]
    bolen = torch.exp(torch.arange(0, d, 2, dtype=torch.float64) * (-math.log(10000.0) / d))
    pe[:, 0::2] = torch.sin(konum * bolen)
    pe[:, 1::2] = torch.cos(konum * bolen)
    return pe


class TransformerDil(nn.Module):
    """GPT-2 düzeninde küçük bir dil modeli: normalleştirme önde, nedensel maske, sonda bir normalleştirme daha."""

    def __init__(self, V):
        super().__init__()
        self.gomme = nn.Embedding(V, D_MODEL)
        self.register_buffer("konum", konum_kodu(EN_UZUN, D_MODEL), persistent=False)
        self.bloklar = nn.ModuleList(
            nn.TransformerEncoderLayer(D_MODEL, BAS, FF, dropout=0.0, activation="relu", batch_first=True, norm_first=True) for _ in range(BLOK)
        )
        self.son = nn.LayerNorm(D_MODEL)
        self.cikis = nn.Linear(D_MODEL, V)

    def forward(self, x):
        n = x.shape[1]
        h = self.gomme(x) + self.konum[:n]
        maske = nn.Transformer.generate_square_subsequent_mask(n)
        for b in self.bloklar:
            h = b(h, src_mask=maske, is_causal=True)
        return self.cikis(self.son(h))


def transformer_bolumu():
    sonuc = {}
    for dil in ("tr", "en"):
        torch.manual_seed(4)
        m = TransformerDil(len(SOZLUK[dil]))
        dil_egit(m, dil, 8, 0.005, 4)
        yuvarla(m)
        kayip, dogruluk = dil_olc(m, dil)
        sonuc[dil] = {"agirlik": agirlik(m), "kayip": kayip, "dogruluk": dogruluk}
        print("transformer", dil, kayip, dogruluk, sum(p.numel() for p in m.parameters()))
    yaz("transformer", {"blok": BLOK, "bas": BAS, "ff": FF, "enUzun": EN_UZUN, **sonuc})


if __name__ == "__main__":
    bolumler = sys.argv[1:] or ["veri", "gomme", "rnn", "hatirlama", "ceviri", "transformer"]
    for b in bolumler:
        globals()[f"{b}_bolumu"]()
