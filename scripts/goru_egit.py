"""Bilgisayarlı görü ünitesinin verisi ve eğitimi. Tuvalleri, videoyu ve dört modelin ağırlıklarını bu betik üretir.

Hazır veri kümesi indirilmez. Rakam ve harfler 10. ünitenin kalem çizgisi şablonlarından çizilir. Değerler 0-1
arasıdır: 0 boş kağıt, 1 kalem. Tuval 48 × 48'dir, üstüne 1 ile 3 arası rakam konur ve her rakamın kutusu kalem
izinin kapladığı piksellerden çıkar. Video sabit bir kameranın 48 × 32'lik 24 karesidir.

Eğitim PyTorch'la, float64'te, tek iş parçacığında ve sabit tohumla yapılır; betik her çalıştığında aynı sayıları
verir. Modeller: HOG üstünde doğrusal sınıflayıcı, öneri sınıflayıcısı ve kutu başı, tek aşamalı tespit ağı,
atlama bağlantılı ve bağlantısız küçük U-Net.

Kullanım: python scripts/goru_egit.py
Gereken paketler: numpy, torch, opencv-python, scikit-image.
Çıktılar: src/lib/goru-*.json
"""

import base64
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from skimage.feature import hog

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
from evrisimli_egit import HARF_SABLON, HARFLER, Kucuk, bayta, rakamlar  # noqa: E402
from rakam_egit import SABLONLAR  # noqa: E402

torch.set_num_threads(1)
torch.set_default_dtype(torch.float64)

T = 48  # tuvalin kenarı
S = 6  # tek aşamalı ağın ızgarası: 48 / 8
HUCRE = T // S
KIRP = 16  # öneri sınıflayıcısının girdisi
ARKA = 10  # öneri sınıflayıcısında arka plan sınıfı
ESIKLER = (0.3, 0.6)  # bölge önerilerinde eşik düzeyleri
EN_KUCUK_ALAN = 3  # bundan küçük bileşen gürültü sayılır
KALEM = 0.3  # kutu ve segmentasyon etiketi için kalem sayılan en küçük değer


# --- Çizim ---


def sekil(cizgiler, rng, boy, cx, cy, W, H, aci_derece=10.0):
    """Bir yazılışı W × H tuvale, merkezi (cx, cy) ve boyu boy piksel olacak biçimde çizer. 0-1 arası değer döndürür."""
    a = math.radians(rng.uniform(-aci_derece, aci_derece))
    kayma = rng.uniform(-0.2, 0.2)
    sx = rng.uniform(0.75, 1.05)
    kalin = rng.uniform(0.55, 0.95) * boy / 14
    parcalar = []
    for cizgi in cizgiler:
        p = []
        for x, y in cizgi:
            x, y = x - 0.5 + rng.uniform(-0.03, 0.03), y - 0.5 + rng.uniform(-0.03, 0.03)
            x = x * sx + kayma * y
            p.append((x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)))
        parcalar.append(np.array(p) * boy)
    hepsi = np.concatenate(parcalar)
    orta = (hepsi.min(0) + hepsi.max(0)) / 2
    merkez = np.stack(np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5), -1).reshape(-1, 2)
    d = np.full(W * H, np.inf)
    for p in parcalar:
        p = p - orta + (cx, cy)
        for (x0, y0), (x1, y1) in zip(p, p[1:]):
            dx, dy = x1 - x0, y1 - y0
            uz = dx * dx + dy * dy
            t = np.zeros(W * H) if uz == 0 else np.clip(((merkez[:, 0] - x0) * dx + (merkez[:, 1] - y0) * dy) / uz, 0, 1)
            d = np.minimum(d, np.hypot(merkez[:, 0] - x0 - t * dx, merkez[:, 1] - y0 - t * dy))
    return np.clip(kalin + 0.5 - d, 0, 1).reshape(H, W)


def kutusu(iz):
    """Kalem izinin kutusu: KALEM'den koyu piksellerin en solu, en üstü ve en sağının, en altının bir fazlası."""
    r, c = np.nonzero(iz >= KALEM)
    if len(r) == 0:
        return None
    return [int(c.min()), int(r.min()), int(c.max()) + 1, int(r.max()) + 1]


def ust_uste(a, b, bosluk=0):
    return a[0] < b[2] + bosluk and b[0] < a[2] + bosluk and a[1] < b[3] + bosluk and b[1] < a[3] + bosluk


def tuval(rng, adet=None, harf=0, gurultu=0.035):
    """48 × 48 tuval. Rakamlar birbirine binmez, aralarında en az iki piksel kalır; merkezleri tek aşamalı ağın
    ayrı hücrelerine düşer. harf verilirse o kadar harf de konur. Dönen: bayt görüntü, kutular [x1, y1, x2, y2,
    sınıf] ve piksel etiketleri: 0 kağıt, 1 rakam, 2 harf."""
    adet = rng.randint(1, 4) if adet is None else adet
    goruntu = np.zeros((T, T))
    etiket = np.zeros((T, T), dtype=np.int64)
    kutular, hucreler = [], set()
    istenen = [("rakam", None)] * adet + [("harf", None)] * harf
    for tur, _ in istenen:
        for _deneme in range(60):
            boy = rng.uniform(12, 20)
            cx, cy = rng.uniform(boy * 0.45, T - boy * 0.45), rng.uniform(boy * 0.55, T - boy * 0.55)
            if tur == "rakam":
                sinif = rng.randint(10)
                iz = sekil(SABLONLAR[sinif][rng.randint(len(SABLONLAR[sinif]))], rng, boy, cx, cy, T, T)
            else:
                sinif = 10 + rng.randint(len(HARFLER))
                iz = sekil(HARF_SABLON[HARFLER[sinif - 10]][0], rng, boy, cx, cy, T, T)
            k = kutusu(iz)
            if k is None or k[0] == 0 or k[1] == 0 or k[2] == T or k[3] == T:
                continue
            hucre = (int((k[1] + k[3]) / 2 // HUCRE), int((k[0] + k[2]) / 2 // HUCRE))
            if any(ust_uste(k, b, 2) for b in kutular) or (tur == "rakam" and hucre in hucreler):
                continue
            if tur == "rakam":
                hucreler.add(hucre)
            kutular.append(k + [sinif])
            etiket[(iz >= KALEM) & (iz >= goruntu)] = 1 if tur == "rakam" else 2
            goruntu = np.maximum(goruntu, iz)
            break
    goruntu = np.clip(goruntu + rng.normal(0, gurultu, goruntu.shape), 0, 1)
    rakam_kutulari = [k for k in kutular if k[4] < 10]
    return bayta(goruntu), rakam_kutulari, etiket


# --- Bölge önerileri: seçici aramanın sade hali ---


def bilesenler(bayt, esik):
    """Eşiğin üstündeki piksellerin 8 komşulu bağlantılı bileşenlerinin kutuları, ilk pikselin satır satır taramadaki
    sırasıyla. OpenCV'nin numaraları bu sırayı her zaman izlemez; iki satırlık bloklarla tarar. Bu yüzden yeniden
    sıralanır, sitedeki bilesenler de bu sırayı kullanır."""
    ikili = (bayt > esik * 255).astype(np.uint8)
    n, etiket, istat, _ = cv2.connectedComponentsWithStats(ikili, connectivity=8)
    ilk = [int(np.argmax(etiket.ravel() == i)) for i in range(1, n)]
    istat = istat[1:][np.argsort(ilk, kind="stable")]
    return [[int(x), int(y), int(x + w), int(y + h)] for x, y, w, h, alan in istat if alan >= EN_KUCUK_ALAN]


def bosluk(a, b):
    """İki kutunun arasındaki boşluk: yatay ve dikey açıklıkların toplamı; değiyorlarsa 0."""
    return max(0, max(a[0], b[0]) - min(a[2], b[2])) + max(0, max(a[1], b[1]) - min(a[3], b[3]))


def oneriler(bayt):
    """Her eşikte bileşenler bulunur; en yakın iki bölge tek tek birleştirilir ve her birleşim yeni bir öneri olur.
    Aynı kutu iki kez önerilmez."""
    sonuc = []
    for esik in ESIKLER:
        bolgeler = bilesenler(bayt, esik)
        sonuc += bolgeler
        while len(bolgeler) > 1:
            en = None
            for i in range(len(bolgeler)):
                for j in range(i + 1, len(bolgeler)):
                    d = bosluk(bolgeler[i], bolgeler[j])
                    if en is None or d < en[0]:
                        en = (d, i, j)
            _, i, j = en
            a, b = bolgeler[i], bolgeler[j]
            yeni = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]
            bolgeler = [k for n, k in enumerate(bolgeler) if n not in (i, j)] + [yeni]
            sonuc.append(yeni)
    tekil = []
    for k in sonuc:
        if k not in tekil:
            tekil.append(k)
    return tekil


def iou(a, b):
    g = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    y = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    kesisim = g * y
    birlesim = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - kesisim
    return kesisim / birlesim if birlesim > 0 else 0.0


def kirp(bayt, k):
    """Öneri kutusu kesilir ve 16 × 16'ya çift doğrusal ara değerle ölçeklenir, R-CNN'deki gibi en boy oranı korunmaz."""
    x = torch.tensor(bayt[k[1] : k[3], k[0] : k[2]] / 255.0)[None, None]
    return F.interpolate(x, size=(KIRP, KIRP), mode="bilinear", align_corners=False)[0, 0].numpy()


def baglamli(k):
    """Öneri kutusu her kenarda enin ve boyun dörtte biri kadar büyütülür, R-CNN'in çevre payı gibi. Ağ böylece
    nesnenin kutunun dışına taşıp taşmadığını görür ve kutuyu doğru yöne düzeltebilir."""
    px, py = (k[2] - k[0] + 2) // 4, (k[3] - k[1] + 2) // 4
    return [k[0] - px, k[1] - py, k[2] + px, k[3] + py]


def baglamli_kirp(bayt, k):
    """Çevre paylı kırpıntı; tuvalin dışına taşan kısım kağıttır, yani sıfır."""
    b = baglamli(k)
    P = T
    return kirp(np.pad(bayt, P), [b[0] + P, b[1] + P, b[2] + P, b[3] + P])


def kutu_hedefi(p, g):
    """R-CNN'in kutu düzeltme hedefi: merkez kayması kutu boyuna göre, en ve boy oranın logaritması."""
    pw, ph = p[2] - p[0], p[3] - p[1]
    gw, gh = g[2] - g[0], g[3] - g[1]
    return [((g[0] + g[2]) / 2 - (p[0] + p[2]) / 2) / pw, ((g[1] + g[3]) / 2 - (p[1] + p[3]) / 2) / ph, math.log(gw / pw), math.log(gh / ph)]


# --- Modeller ---


class Oneri(nn.Module):
    """10. ünitenin küçük ağı 11 sınıfla: 10 rakam ve arka plan. Aynı 400 özellikten kutu başı dört düzeltme verir."""

    def __init__(self):
        super().__init__()
        self.ag = Kucuk(11)
        self.kutu = nn.Linear(400, 4)

    def forward(self, x):
        o = self.ag.ozellik(x)
        return self.ag.fc(o), self.kutu(o)


class TekAsamali(nn.Module):
    """48 × 48 tuval: üç kez 3 × 3 evrişim, ReLU ve 2 × 2 max pooling, bir 3 × 3 evrişim ve ReLU daha, sonra 1 × 1
    evrişim. Çıktı 6 × 6 × 15: nesne, merkezin hücre içindeki yeri x ve y, en ve boy, 10 sınıf."""

    def __init__(self):
        super().__init__()
        self.c1 = nn.Conv2d(1, 8, 3, padding=1)
        self.c2 = nn.Conv2d(8, 16, 3, padding=1)
        self.c3 = nn.Conv2d(16, 16, 3, padding=1)
        self.c4 = nn.Conv2d(16, 16, 3, padding=1)
        self.bas = nn.Conv2d(16, 15, 1)

    def forward(self, x):
        for c in (self.c1, self.c2, self.c3):
            x = F.max_pool2d(F.relu(c(x)), 2)
        return self.bas(F.relu(self.c4(x)))


class UNet(nn.Module):
    """48 × 48 tuval, iki kez daralır, iki kez genişler. atlama ise genişleyen yol daralan yoldaki aynı boydaki
    haritayı kanallarına ekler. Çıktı her piksel için üç sınıf: kağıt, rakam, harf."""

    def __init__(self, atlama=True):
        super().__init__()
        self.atlama = atlama
        self.e1 = nn.Conv2d(1, 8, 3, padding=1)
        self.e2 = nn.Conv2d(8, 16, 3, padding=1)
        self.orta = nn.Conv2d(16, 16, 3, padding=1)
        self.y1 = nn.ConvTranspose2d(16, 8, 2, stride=2)
        self.d1 = nn.Conv2d(8 + (16 if atlama else 0), 8, 3, padding=1)
        self.y2 = nn.ConvTranspose2d(8, 8, 2, stride=2)
        self.d2 = nn.Conv2d(8 + (8 if atlama else 0), 8, 3, padding=1)
        self.cikis = nn.Conv2d(8, 3, 1)

    def forward(self, x):
        a = F.relu(self.e1(x))
        b = F.relu(self.e2(F.max_pool2d(a, 2)))
        m = F.relu(self.orta(F.max_pool2d(b, 2)))
        u = F.relu(self.y1(m))
        u = F.relu(self.d1(torch.cat([u, b], 1) if self.atlama else u))
        u = F.relu(self.y2(u))
        u = F.relu(self.d2(torch.cat([u, a], 1) if self.atlama else u))
        return self.cikis(u)


def baslat(model, tohum):
    torch.manual_seed(tohum)
    for p in model.parameters():
        if p.dim() == 1:
            nn.init.zeros_(p)
        else:
            nn.init.kaiming_normal_(p, nonlinearity="relu")


def yuvarla(model, basamak=4):
    with torch.no_grad():
        for p in model.parameters():
            p.copy_(torch.round(p * 10**basamak) / 10**basamak)
    return model


def agirlik(m):
    return {k: [round(float(v), 4) for v in t.reshape(-1)] for k, t in m.state_dict().items()}


def b64(x):
    return base64.b64encode(np.asarray(x, dtype=np.uint8).tobytes()).decode()


def yaz(ad, veri):
    (KOK / f"src/lib/goru-{ad}.json").write_text(json.dumps(veri, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")


def adimla(model, kayip_fn, n, tohum, epok, yigin, lr):
    """Ortak eğitim döngüsü: Adam, karıştırılmış yığınlar, yarı yolda öğrenme oranı üçte birine iner."""
    rng = np.random.RandomState(tohum)
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    for e in range(epok):
        sira = rng.permutation(n)
        toplam = 0.0
        for k in range(0, n, yigin):
            opt.zero_grad()
            l = kayip_fn(torch.tensor(sira[k : k + yigin]))
            l.backward()
            opt.step()
            toplam += float(l.detach()) * len(sira[k : k + yigin])
        if e == epok // 2:
            for g in opt.param_groups:
                g["lr"] /= 3
        print(f"  epok {e + 1}: {toplam / n:.4f}", flush=True)
    return model


# --- HOG ---


def hog_ozellik(x):
    return hog(x, orientations=9, pixels_per_cell=(4, 4), cells_per_block=(2, 2), block_norm="L2-Hys", feature_vector=True)


# Işık değişimi: kağıt griye döner, kalemle kağıt arasındaki fark azalır. Değer = kağıt + fark × kalem.
ISIKLAR = [(0.0, 1.0), (0.15, 0.7), (0.25, 0.5), (0.35, 0.35), (0.45, 0.25)]


def isikla(X, duzey):
    kagit, fark = ISIKLAR[duzey]
    return np.round((kagit + fark * X) * 255) / 255


def hog_bolumu():
    print("HOG", flush=True)
    X, Y = rakamlar(6000, 21)
    Xd, Yd = rakamlar(1000, 22)
    H = np.stack([hog_ozellik(x) for x in X])
    egit = {}
    for ad, girdi in (("hog", H), ("piksel", X.reshape(len(X), -1))):
        m = nn.Linear(girdi.shape[1], 10)
        baslat(m, 0)
        Xt, Yt = torch.tensor(girdi), torch.tensor(Y)
        adimla(m, lambda i: F.cross_entropy(m(Xt[i]), Yt[i]) + 1e-4 * (m.weight**2).sum(), len(X), 0, 30, 64, 0.01)
        egit[ad] = yuvarla(m)
    veri = json.loads((KOK / "src/lib/evrisimli-veri.json").read_text(encoding="utf-8"))
    cnn = Kucuk()
    cnn.load_state_dict({k: torch.tensor(v).reshape(cnn.state_dict()[k].shape) for k, v in veri["ana"].items()})
    dogruluk = {"hog": [], "piksel": [], "cnn": []}
    with torch.no_grad():
        for d in range(len(ISIKLAR)):
            Xi = isikla(Xd, d)
            Hi = torch.tensor(np.stack([hog_ozellik(x) for x in Xi]))
            dogruluk["hog"].append(round(float((egit["hog"](Hi).argmax(1) == torch.tensor(Yd)).double().mean()), 4))
            dogruluk["piksel"].append(round(float((egit["piksel"](torch.tensor(Xi.reshape(len(Xi), -1))).argmax(1) == torch.tensor(Yd)).double().mean()), 4))
            dogruluk["cnn"].append(round(float((cnn(torch.tensor(Xi).unsqueeze(1)).argmax(1) == torch.tensor(Yd)).double().mean()), 4))
    print(" ", dogruluk, flush=True)
    ornek_idx = [i for r in range(10) for i in [j for j in range(len(Yd)) if Yd[j] == r][:5]]
    yaz(
        "hog",
        {
            "hog": agirlik(egit["hog"]),
            "piksel": agirlik(egit["piksel"]),
            "isiklar": ISIKLAR,
            "dogruluk": dogruluk,
            "ornekler": b64(bayta(Xd[ornek_idx])),
        },
    )


# --- Öneri sınıflayıcısı ---


def oneri_verisi(adet, tohum):
    """Tuvallerin bölge önerilerinden ve gerçek kutuların çevresinden kırpılmış örnekler. Gerçek kutuyla IoU'su
    0,5 ve üstü olan öneri o rakamdır ve kutu hedefi vardır; 0,3'ün altındaki arka plandır; aradakiler atılır."""
    rng = np.random.RandomState(tohum)
    X, Y, K = [], [], []
    for _ in range(adet):
        bayt, gercek, _ = tuval(rng)
        adaylar = oneriler(bayt)
        for g in gercek:
            for _ in range(3):
                w, h = g[2] - g[0], g[3] - g[1]
                j = [g[0] + rng.randint(-w // 5, w // 5 + 1), g[1] + rng.randint(-h // 5, h // 5 + 1), g[2] + rng.randint(-w // 5, w // 5 + 1), g[3] + rng.randint(-h // 5, h // 5 + 1)]
                j = [max(0, j[0]), max(0, j[1]), min(T, j[2]), min(T, j[3])]
                if j[2] - j[0] >= 3 and j[3] - j[1] >= 3:
                    adaylar.append(j)
        for _ in range(4):
            x1, y1 = rng.randint(0, T - 6), rng.randint(0, T - 6)
            adaylar.append([x1, y1, min(T, x1 + rng.randint(6, 24)), min(T, y1 + rng.randint(6, 24))])
        for p in adaylar:
            if p[2] - p[0] < 2 or p[3] - p[1] < 2:
                continue
            en = max(gercek, key=lambda g: iou(p, g[:4]))
            o = iou(p, en[:4])
            if o >= 0.5:
                X.append(baglamli_kirp(bayt, p))
                Y.append(en[4])
                K.append(kutu_hedefi(p, en[:4]))
            elif o < 0.3:
                X.append(baglamli_kirp(bayt, p))
                Y.append(ARKA)
                K.append([0, 0, 0, 0])
    return np.stack(X), np.array(Y), np.array(K)


# Kutu hedefleri çok küçüktür, merkez kayması 0,05 civarı. Faster R-CNN'deki gibi 10, 10, 5, 5 ile büyütülmezse
# kayıpta sınıflama ağır basar ve kutu başı neredeyse hiç öğrenmez.
OLCEK = torch.tensor([10.0, 10.0, 5.0, 5.0], dtype=torch.float64)


def oneri_bolumu():
    print("öneri sınıflayıcısı", flush=True)
    X, Y, K = oneri_verisi(4000, 31)
    Xd, Yd, Kd = oneri_verisi(500, 32)
    print(f"  {len(X)} örnek, arka plan payı {np.mean(Y == ARKA):.2f}", flush=True)
    m = Oneri()
    baslat(m, 0)
    Xt, Yt, Kt = torch.tensor(X).unsqueeze(1), torch.tensor(Y), torch.tensor(K)

    def kayip(i):
        skor, kutu = m(Xt[i])
        nesne = Yt[i] != ARKA
        l = F.cross_entropy(skor, Yt[i])
        if nesne.any():
            l = l + F.smooth_l1_loss(kutu[nesne], Kt[i][nesne] * OLCEK)
        return l

    adimla(m, kayip, len(X), 0, 14, 64, 0.005)
    # Ağ ölçekli hedefi öğrendi; ölçek son katmana bölünerek geri alınır, çıkarım kodu ham düzeltmeyi okur.
    with torch.no_grad():
        m.kutu.weight /= OLCEK[:, None]
        m.kutu.bias /= OLCEK
    yuvarla(m)
    with torch.no_grad():
        skor, _ = m(torch.tensor(Xd).unsqueeze(1))
        dogruluk = round(float((skor.argmax(1) == torch.tensor(Yd)).double().mean()), 4)
    print("  deneme doğruluğu", dogruluk, flush=True)
    yaz("oneri", {"agirlik": agirlik(m), "dogruluk": dogruluk})


# --- Tek aşamalı tespit ---


def tek_hedef(kutular):
    """6 × 6 × 15 hedef: merkezi hücreye düşen rakam o hücrenin sorumluluğundadır."""
    h = np.zeros((15, S, S))
    for x1, y1, x2, y2, c in kutular:
        cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
        r, s = int(cy // HUCRE), int(cx // HUCRE)
        h[0, r, s] = 1
        h[1, r, s] = cx / HUCRE - s
        h[2, r, s] = cy / HUCRE - r
        h[3, r, s] = (x2 - x1) / T
        h[4, r, s] = (y2 - y1) / T
        h[5 + c, r, s] = 1
    return h


def tek_bolumu(tuvaller):
    print("tek aşamalı tespit", flush=True)
    rng = np.random.RandomState(41)
    X, Hd = [], []
    for _ in range(16000):
        bayt, kutular, _ = tuval(rng)
        X.append(bayt / 255.0)
        Hd.append(tek_hedef(kutular))
    Xt, Ht = torch.tensor(np.stack(X)).unsqueeze(1), torch.tensor(np.stack(Hd))
    m = TekAsamali()
    baslat(m, 0)

    def kayip(i):
        y, h = m(Xt[i]), Ht[i]
        nesne = h[:, 0] > 0
        l = F.binary_cross_entropy_with_logits(y[:, 0], h[:, 0])
        yer = torch.sigmoid(y[:, 1:5]).permute(0, 2, 3, 1)[nesne]
        l = l + 5 * F.mse_loss(yer, h[:, 1:5].permute(0, 2, 3, 1)[nesne], reduction="sum") / len(i)
        sinif = y[:, 5:].permute(0, 2, 3, 1)[nesne]
        l = l + F.cross_entropy(sinif, h[:, 5:].permute(0, 2, 3, 1)[nesne].argmax(1), reduction="sum") / len(i)
        return l

    adimla(m, kayip, len(X), 0, 16, 32, 0.003)
    yuvarla(m)
    # Deneme: güveni 0,5'in üstündeki kutuların gerçek kutuyla IoU'su 0,5 ve sınıfı doğruysa doğru tespit.
    dogru = yanlis = kacan = 0
    with torch.no_grad():
        for _ in range(500):
            bayt, kutular, _ = tuval(rng)
            y = m(torch.tensor(bayt / 255.0)[None, None])[0]
            tahmin = []
            for r in range(S):
                for s in range(S):
                    p = torch.sigmoid(y[0, r, s]) * torch.softmax(y[5:, r, s], 0).max()
                    if p > 0.5:
                        ox, oy, w, h = torch.sigmoid(y[1:5, r, s]).tolist()
                        cx, cy = (s + ox) * HUCRE, (r + oy) * HUCRE
                        tahmin.append(([cx - w * T / 2, cy - h * T / 2, cx + w * T / 2, cy + h * T / 2], int(y[5:, r, s].argmax())))
            kalan = list(kutular)
            for k, c in tahmin:
                es = [g for g in kalan if g[4] == c and iou(k, g[:4]) >= 0.5]
                if es:
                    kalan.remove(es[0])
                    dogru += 1
                else:
                    yanlis += 1
            kacan += len(kalan)
    olcut = {"dogru": dogru, "yanlis": yanlis, "kacan": kacan}
    print(" ", olcut, flush=True)
    yaz("tek", {"agirlik": agirlik(m), "olcut": olcut})


# --- U-Net ---


def unet_bolumu():
    print("U-Net", flush=True)
    rng = np.random.RandomState(51)
    X, E = [], []
    for _ in range(8000):
        bayt, _, etiket = tuval(rng, adet=rng.randint(1, 3), harf=rng.randint(1, 3))
        X.append(bayt / 255.0)
        E.append(etiket)
    Xd, Ed = [], []
    for _ in range(300):
        bayt, _, etiket = tuval(rng, adet=rng.randint(1, 3), harf=rng.randint(1, 3))
        Xd.append(bayt / 255.0)
        Ed.append(etiket)
    Xt, Et = torch.tensor(np.stack(X)).unsqueeze(1), torch.tensor(np.stack(E))
    Xdt, Edt = torch.tensor(np.stack(Xd)).unsqueeze(1), torch.tensor(np.stack(Ed))
    sonuc = {}
    for ad, atlama in (("unet", True), ("atlamasiz", False)):
        m = UNet(atlama)
        baslat(m, 0)
        # Kağıt piksellerin çoğunluğu kaybı ezmesin diye kalem sınıfları daha ağır sayılır.
        agir = torch.tensor([0.2, 1.0, 1.0])
        adimla(m, lambda i: F.cross_entropy(m(Xt[i]), Et[i], weight=agir), len(X), 0, 12, 32, 0.003)
        yuvarla(m)
        with torch.no_grad():
            t = m(Xdt).argmax(1)
        siniflar = []
        for c in range(3):
            kesisim = ((t == c) & (Edt == c)).sum()
            birlesim = ((t == c) | (Edt == c)).sum()
            siniflar.append(round(float(kesisim / birlesim), 4))
        sonuc[ad] = {"agirlik": agirlik(m), "pikselDogruluk": round(float((t == Edt).double().mean()), 4), "sinifIou": siniflar}
        print(" ", ad, sonuc[ad]["pikselDogruluk"], siniflar, flush=True)
    yaz("unet", sonuc)


# --- Video ---

VG, VY, VK = 48, 32, 24  # videonun eni, boyu ve kare sayısı


def video():
    """Sabit kamera: arka planda duran iki harf ve bir çizgi, ışık yavaşça kararır. Üç rakam geçer: 2 soldan sağa,
    7 sağdan sola ve ortada 2'nin önünden geçer, 4 sağdan girip on kare durur, sonra geldiği yere döner."""
    rng = np.random.RandomState(61)
    arka = np.zeros((VY, VG))
    arka = np.maximum(arka, sekil(HARF_SABLON["H"][0], rng, 9, 8, 7, VG, VY) * 0.55)
    arka = np.maximum(arka, sekil(HARF_SABLON["T"][0], rng, 9, 25, 7, VG, VY) * 0.55)
    arka[27, :] = np.maximum(arka[27, :], 0.45)
    # Rakamların yolu: her kare için merkez.
    yollar = {
        2: [(-6 + 2.0 * t, 13.0) for t in range(VK)],
        7: [(54 - 2.6 * t, 18.0) for t in range(VK)],
        4: [(max(38.0, 54 - 3.2 * t) if t < 15 else 38.0 + 4.0 * (t - 14), 9.0) for t in range(VK)],
    }
    sekiller = {r: SABLONLAR[r][0] for r in yollar}
    kareler, kutular = [], {r: [] for r in yollar}
    # Her rakam bir kez rastgele biçimlenir ve bütün karelerde aynı kalır: aynı rng durumu her karede yeniden kurulur.
    tohumlar = {r: 70 + r for r in yollar}
    for t in range(VK):
        k = arka.copy()
        izler = {}
        for r, yol in yollar.items():
            cx, cy = yol[t]
            iz = sekil(sekiller[r], np.random.RandomState(tohumlar[r]), 12, cx, cy, VG, VY, aci_derece=6)
            izler[r] = iz
            k = np.maximum(k, iz)
        k = np.clip(k + 0.12 * t / (VK - 1) + rng.normal(0, 0.03, k.shape), 0, 1)
        kareler.append(bayta(k))
        for r, iz in izler.items():
            kutular[r].append(kutusu(iz))
    # Ölçüm gürültüsü için standart normal sayılar: tespit = gerçek merkez + gürültü × bunlar.
    z = np.round(rng.normal(0, 1, (VK, len(yollar), 2)), 4)
    yaz(
        "video",
        {
            "en": VG,
            "boy": VY,
            "kare": VK,
            "kareler": b64(np.stack(kareler)),
            "nesneler": [{"rakam": r, "kutular": kutular[r]} for r in yollar],
            "z": z.reshape(-1).tolist(),
        },
    )


if __name__ == "__main__":
    adim = sys.argv[1:] or ["video", "tuval", "hog", "oneri", "tek", "unet"]
    if "video" in adim:
        video()
    if "tuval" in adim:
        # Sahnelerin tuvalleri: tespit için altı, segmentasyon için dört.
        rng = np.random.RandomState(7)
        tespit = []
        for adet in [3, 2, 3, 1, 2, 3]:
            bayt, kutular, _ = tuval(rng, adet=adet)
            tespit.append({"bayt": b64(bayt), "kutular": kutular, "oneriler": oneriler(bayt)})
        seg = []
        for adet, harf in [(2, 2), (1, 2), (2, 1), (1, 1)]:
            bayt, _, etiket = tuval(rng, adet=adet, harf=harf)
            seg.append({"bayt": b64(bayt), "etiket": b64(etiket)})
        yaz("tuval", {"kenar": T, "tespit": tespit, "segmentasyon": seg})
    if "hog" in adim:
        hog_bolumu()
    if "oneri" in adim:
        oneri_bolumu()
    if "tek" in adim:
        tek_bolumu(None)
    if "unet" in adim:
        unet_bolumu()
