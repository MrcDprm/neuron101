"""11. ünitenin testleri için kütüphanelerin sonuçlarını üretir: tests/veri/goru-referans.json.

Site OpenCV'yi, scikit-image'ı, torchvision'ı ve SciPy'ı çalıştıramaz; testler sitedeki hesabı bu dosyadaki sayılarla
karşılaştırır. Büyük float64 sonuçlar için üç toplam saklanır: değerlerin toplamı, karelerinin toplamı ve sıraya
göre ağırlıklı toplamı. Ağlar scripts/goru_egit.py'nin sınıflarıyla, JSON'daki ağırlıklarla kurulur.

Kullanım: python scripts/goru_referans.py
Gereken paketler: numpy, opencv-python, scikit-image, scipy, torch, torchvision.
"""

import base64
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn.functional as F
import torchvision
from scipy.optimize import linear_sum_assignment
from skimage.feature import hog

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
from goru_egit import Oneri, TekAsamali, UNet, baglamli_kirp, isikla, kirp  # noqa: E402

torch.set_default_dtype(torch.float64)
torch.set_num_threads(1)


def oku(ad):
    return json.loads((KOK / f"src/lib/goru-{ad}.json").read_text(encoding="utf-8"))


def baytlar(b64, *sekil):
    return np.frombuffer(base64.b64decode(b64), np.uint8).reshape(*sekil)


def toplamlar(a):
    v = np.asarray(a.detach() if torch.is_tensor(a) else a, np.float64).ravel()
    w = (np.arange(v.size) % 97) + 1
    return [float(v.sum()), float((v * v).sum()), float((v * w).sum())]


def yukle(model, agirlik):
    model.load_state_dict({k: torch.tensor(v).reshape(model.state_dict()[k].shape) for k, v in agirlik.items()})
    return model.eval()


r = {}
TUVAL = oku("tuval")
VIDEO = oku("video")
T = TUVAL["kenar"]

# --- Arka plan çıkarma: OpenCV ---
kareler = baytlar(VIDEO["kareler"], VIDEO["kare"], VIDEO["boy"], VIDEO["en"]).astype(np.float64)
r["arkaPlan"] = []
for hiz, esik in [(0.05, 30), (0.2, 50)]:
    arka = kareler[0].copy()
    maskeler, arkalar = [], []
    for t in range(len(kareler)):
        arkalar.append(arka.copy())
        _, m = cv2.threshold(cv2.absdiff(kareler[t], arka), esik, 255, cv2.THRESH_BINARY)
        maskeler.append(cv2.medianBlur(m.astype(np.uint8), 3))
        cv2.accumulateWeighted(kareler[t], arka, hiz)
    r["arkaPlan"].append(
        {
            "hiz": hiz,
            "esik": esik,
            "arka": [toplamlar(a) for a in arkalar],
            "maske": base64.b64encode(np.stack(maskeler).tobytes()).decode(),
        }
    )
fark = []
for t in range(1, len(kareler)):
    _, m = cv2.threshold(cv2.absdiff(kareler[t], kareler[t - 1]), 40, 255, cv2.THRESH_BINARY)
    fark.append(m.astype(np.uint8))
r["kareFarki"] = {"esik": 40, "maske": base64.b64encode(np.stack(fark).tobytes()).decode()}

# --- HOG: scikit-image ---
HOG = oku("hog")
ornekler = baytlar(HOG["ornekler"], -1, 16, 16)
r["hog"] = []
for hucre in (4, 8):
    r["hog"].append(
        {
            "hucre": hucre,
            "ozellik": [toplamlar(hog(x / 255.0, orientations=9, pixels_per_cell=(hucre, hucre), cells_per_block=(2, 2), block_norm="L2-Hys")) for x in ornekler],
            "ilk": hog(ornekler[0] / 255.0, orientations=9, pixels_per_cell=(hucre, hucre), cells_per_block=(2, 2), block_norm="L2-Hys").tolist(),
        }
    )

# --- IoU ve NMS: torchvision ---
rng = np.random.RandomState(5)


def rastgele_kutular(n):
    xy = rng.uniform(0, 40, (n, 2))
    wh = rng.uniform(0, 16, (n, 2))
    return np.concatenate([xy, xy + wh], 1)


a, b = rastgele_kutular(12), rastgele_kutular(9)
# Kenar durumları: aynı kutu, değen kutular, sıfır alanlı kutu, iç içe kutular.
a[0], b[0] = [5, 5, 15, 15], [5, 5, 15, 15]
a[1], b[1] = [0, 0, 10, 10], [10, 0, 20, 10]
a[2], b[2] = [3, 3, 3, 9], [0, 0, 10, 10]
a[3], b[3] = [2, 2, 12, 12], [4, 4, 8, 8]
r["iou"] = {"a": a.tolist(), "b": b.tolist(), "iou": torchvision.ops.box_iou(torch.tensor(a), torch.tensor(b)).tolist()}
r["nms"] = []
for n, esik in [(15, 0.3), (15, 0.5), (25, 0.7), (25, 0.0)]:
    k = rastgele_kutular(n)
    g = rng.permutation(n) / n + rng.uniform(0, 0.01, n)
    r["nms"].append({"kutular": k.tolist(), "guven": g.tolist(), "esik": esik, "tutulan": torchvision.ops.nms(torch.tensor(k), torch.tensor(g), esik).tolist()})

# --- Bağlantılı bileşenler: OpenCV; ölçekleme: PyTorch ---
r["bilesenler"] = []
for t in TUVAL["tespit"]:
    b = baytlar(t["bayt"], T, T)
    sonuc = {}
    for esik in (0.3, 0.6):
        n, etiket, istat, _ = cv2.connectedComponentsWithStats((b > esik * 255).astype(np.uint8), connectivity=8)
        # OpenCV'nin numaraları satır satır tarama sırasını her zaman izlemez; ilk piksele göre yeniden sıralanır.
        ilk = [int(np.argmax(etiket.ravel() == i)) for i in range(1, n)]
        sonuc[str(esik)] = [[int(x), int(y), int(x + w), int(y + h), int(alan)] for x, y, w, h, alan in istat[1:][np.argsort(ilk, kind="stable")]]
    r["bilesenler"].append(sonuc)
ilk = baytlar(TUVAL["tespit"][0]["bayt"], T, T)
# Kutu düzeltmesi: torchvision'ın Faster R-CNN'de kullandığı BoxCoder, ağırlıklar 1. Son satırda en ve boy sınırı.
from torchvision.models.detection._utils import BoxCoder  # noqa: E402

DUZELTMELER = [[0, 0, 0, 0], [0.1, -0.2, 0.3, -0.1], [-0.5, 0.25, -1.0, 0.7], [0, 0, 0, 8], [0.2, 0.1, 6, -3]]
KUTULAR = [[3, 4, 13, 20], [10.5, 2, 30, 17.5], [0, 0, 10, 10]]
r["duzelt"] = []
for k in KUTULAR:
    for d in DUZELTMELER:
        sonuc = BoxCoder((1.0, 1.0, 1.0, 1.0)).decode_single(torch.tensor([d], dtype=torch.float64), torch.tensor([k], dtype=torch.float64))
        r["duzelt"].append({"kutu": k, "d": d, "sonuc": sonuc[0].tolist()})
# Işık değişimi: bütün bayt değerleri, bütün düzeyler; eğitimdeki isikla'nın verdiği bayt.
r["isikla"] = [np.round(isikla(np.arange(256) / 255.0, d) * 255).astype(int).tolist() for d in range(5)]
r["kirp"] = [{"kutu": k, "toplam": toplamlar(kirp(ilk, k))} for k in TUVAL["tespit"][0]["oneriler"]]

# --- Kalman: OpenCV'nin float64 filtresi ---
rng = np.random.RandomState(9)
r["kalman"] = []
for q, olcum_r in [(0.5, 4.0), (0.05, 1.0)]:
    kf = cv2.KalmanFilter(4, 2, 0, cv2.CV_64F)
    kf.transitionMatrix = np.array([[1, 0, 1, 0], [0, 1, 0, 1], [0, 0, 1, 0], [0, 0, 0, 1]], np.float64)
    kf.measurementMatrix = np.array([[1, 0, 0, 0], [0, 1, 0, 0]], np.float64)
    kf.processNoiseCov = np.eye(4) * q
    kf.measurementNoiseCov = np.eye(2) * olcum_r
    z = np.stack([np.array([4 + 2.3 * t, 10 - 0.8 * t]) + rng.normal(0, 2, 2) for t in range(10)])
    kf.statePost = np.array([[z[0, 0]], [z[0, 1]], [0.0], [0.0]])
    kf.errorCovPost = np.diag([olcum_r, olcum_r, 25.0, 25.0])
    adimlar = []
    for t in range(1, 10):
        on = kf.predict().ravel().tolist()
        Pon = kf.errorCovPre.ravel().tolist()
        son = kf.correct(z[t].reshape(2, 1)).ravel().tolist()
        adimlar.append({"tahmin": on, "Ptahmin": Pon, "duzelt": son, "P": kf.errorCovPost.ravel().tolist(), "kazanc": kf.gain.ravel().tolist()})
    r["kalman"].append({"q": q, "r": olcum_r, "z": z.tolist(), "adimlar": adimlar})

# --- Eşleme: SciPy ---
r["eslestir"] = []
for satir, sutun in [(3, 3), (2, 3), (3, 2), (4, 4), (1, 3)]:
    M = rng.uniform(0, 1, (satir, sutun))
    i, j = linear_sum_assignment(M)
    r["eslestir"].append({"maliyet": M.tolist(), "cift": [[int(x), int(y)] for x, y in zip(i, j)]})

# --- Ağlar: PyTorch ---
if (KOK / "src/lib/goru-tek.json").exists():
    oneri = yukle(Oneri(), oku("oneri")["agirlik"])
    kirpintilar = torch.tensor(np.stack([baglamli_kirp(ilk, k) for k in TUVAL["tespit"][0]["oneriler"]])).unsqueeze(1)
    with torch.no_grad():
        skor, kutu = oneri(kirpintilar)
    r["oneriAg"] = {"skor": toplamlar(skor), "kutu": toplamlar(kutu), "tahmin": skor.argmax(1).tolist()}
    tek = yukle(TekAsamali(), oku("tek")["agirlik"])
    tuvaller = torch.tensor(np.stack([baytlar(t["bayt"], T, T) / 255.0 for t in TUVAL["tespit"]])).unsqueeze(1)
    with torch.no_grad():
        y = tek(tuvaller)
    r["tekAg"] = [toplamlar(v) for v in y]
    unet = oku("unet")
    seg = torch.tensor(np.stack([baytlar(t["bayt"], T, T) / 255.0 for t in TUVAL["segmentasyon"]])).unsqueeze(1)
    r["unet"] = {}
    for ad, atlama in (("unet", True), ("atlamasiz", False)):
        m = yukle(UNet(atlama), unet[ad]["agirlik"])
        with torch.no_grad():
            y = m(seg)
        r["unet"][ad] = {"cikis": [toplamlar(v) for v in y], "sinif": [base64.b64encode(v.argmax(0).numpy().astype(np.uint8).tobytes()).decode() for v in y]}

(KOK / "tests/veri/goru-referans.json").write_text(json.dumps(r, separators=(",", ":")) + "\n", encoding="utf-8")
print("yazıldı")
