"""9. ünitenin testleri için OpenCV'nin sonuçlarını üretir: tests/veri/opencv-goruntu.json.

Site OpenCV'yi çalıştıramaz; testler sitedeki hesabı bu dosyadaki sayılarla karşılaştırır. 8 bitlik sonuçlar
base64 baytlarıdır; ikili sonuçlar sekiz pikseli bir bayta sığdırır. float64 sonuçlar için üç toplam saklanır:
değerlerin toplamı, karelerinin toplamı ve sıraya göre ağırlıklı toplamı. Kullanım: python scripts/opencv_referans.py
Gereken paketler: numpy, opencv-python-headless.
"""

import base64
import json
import math
from pathlib import Path

import cv2
import numpy as np

KOK = Path(__file__).resolve().parent.parent
VERI = json.loads((KOK / "src" / "lib" / "goruntu-veri.json").read_text(encoding="utf-8"))
N = VERI["n"]
RENKLI = np.array(VERI["renkli"], np.uint8).reshape(N, N, 3)
GRI = np.array(VERI["gri"], np.uint8).reshape(N, N)
IKILI = (np.array(VERI["ikili"], np.uint8) * 255).reshape(N, N)
G64 = GRI.astype(np.float64)


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, np.uint8).tobytes()).decode()


def bit(a):
    """İkili sonuç: sıfır olmayan pikseller 1, sekiz piksel bir bayt, en anlamlı bit önce."""
    return base64.b64encode(np.packbits(np.asarray(a).ravel() != 0).tobytes()).decode()


def bayt(a):
    return np.clip(np.round(a), 0, 255).astype(np.uint8)


def toplamlar(a):
    v = np.asarray(a, np.float64).ravel()
    w = (np.arange(v.size) % 97) + 1
    return [float(v.sum()), float((v * v).sum()), float((v * w).sum())]


def ondalik(a):
    return toplamlar(a)


def uretec(tohum):
    durum = [int(tohum) & 0xFFFFFFFF]

    def imul(a, b):
        return (a * b) & 0xFFFFFFFF

    def sayi():
        durum[0] = (durum[0] + 0x6D2B79F5) & 0xFFFFFFFF
        t = durum[0]
        t = imul(t ^ (t >> 15), t | 1)
        t ^= (t + imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return sayi


def gauss_gurultu(img, sigma, tohum):
    sayi = uretec(tohum)
    out = []
    for x in img.ravel():
        u = 0.0
        while u == 0:
            u = sayi()
        out.append(float(x) + sigma * math.sqrt(-2 * math.log(u)) * math.cos(2 * math.pi * sayi()))
    return bayt(np.array(out)).reshape(img.shape)


def tuz_biber(img, oran, tohum):
    sayi = uretec(tohum)
    out = []
    for x in img.ravel():
        u = sayi()
        out.append(0 if u < oran / 2 else 255 if u < oran else int(x))
    return np.array(out, np.uint8).reshape(img.shape)


def soldur(img, oran):
    return bayt(128 + (img.astype(np.float64) - 128) * oran)


r = {}
r["gri"] = b64(cv2.cvtColor(RENKLI, cv2.COLOR_RGB2GRAY))
hsv = cv2.cvtColor(RENKLI, cv2.COLOR_RGB2HSV)
r["hsv"] = b64(hsv)
for kayma in (30, 90, 150):
    h = hsv.copy()
    h[..., 0] = (h[..., 0].astype(int) + kayma) % 180
    r[f"ton{kayma}"] = b64(cv2.cvtColor(h, cv2.COLOR_HSV2RGB))
for k in (2, 4, 8):
    r[f"seyrelt{k}"] = b64(cv2.resize(GRI, (N // k, N // k), interpolation=cv2.INTER_NEAREST))
for aci, olcek in ((30, 1.0), (-45, 0.75), (90, 1.5), (135, 1.25)):
    M = cv2.getRotationMatrix2D(((N - 1) / 2, (N - 1) / 2), aci, olcek)
    r[f"matris{aci}_{olcek}"] = M.ravel().tolist()
    for ad, bayrak in (("yakin", cv2.INTER_NEAREST), ("dogrusal", cv2.INTER_LINEAR)):
        w = cv2.warpAffine(G64, M, (N, N), flags=bayrak, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        r[f"afin{aci}_{olcek}_{ad}"] = ondalik(w)
for oran in (0.3, 0.5):
    s = soldur(GRI, oran)
    r[f"esitle{oran}"] = b64(cv2.equalizeHist(s))
    r[f"otsu_soluk{oran}"] = float(cv2.threshold(s, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[0])
CEKIRDEKLER = {
    "kutu": np.full((3, 3), 1 / 9),
    "keskin": np.array([[0, -1, 0], [-1, 5, -1], [0, -1, 0]], np.float64),
    "kabartma": np.array([[-2, -1, 0], [-1, 1, 1], [0, 1, 2]], np.float64),
}
for ad, k in CEKIRDEKLER.items():
    r[f"filtre_{ad}"] = ondalik(cv2.filter2D(G64, cv2.CV_64F, k))
for k in (3, 5, 7, 9, 11):
    r[f"kutu{k}"] = ondalik(cv2.blur(G64, (k, k)))
    r[f"gauss{k}"] = ondalik(cv2.GaussianBlur(G64, (k, k), 0))
for s in (0.5, 1.0, 2.0):
    r[f"gauss5_{s}"] = ondalik(cv2.GaussianBlur(G64, (5, 5), s))
gg = gauss_gurultu(GRI, 20, 3)
tb = tuz_biber(GRI, 0.1, 3)
r["gurultu_gauss"] = b64(gg)
r["gurultu_tuz"] = b64(tb)
for k in (3, 5, 7):
    r[f"medyan_tuz{k}"] = b64(cv2.medianBlur(tb, k))
    r[f"medyan_gauss{k}"] = b64(cv2.medianBlur(gg, k))
r["sobelx"] = ondalik(cv2.Sobel(G64, cv2.CV_64F, 1, 0, ksize=3))
r["sobely"] = ondalik(cv2.Sobel(G64, cv2.CV_64F, 0, 1, ksize=3))
r["buyukluk"] = ondalik(cv2.magnitude(cv2.Sobel(G64, cv2.CV_64F, 1, 0, ksize=3), cv2.Sobel(G64, cv2.CV_64F, 0, 1, ksize=3)))
for s in (0.5, 1.0, 2.0):
    u8 = bayt(cv2.GaussianBlur(G64, (5, 5), s))
    for alt, ust in ((20, 60), (40, 100), (80, 200), (10, 30)):
        r[f"canny{s}_{alt}_{ust}"] = bit(cv2.Canny(u8, alt, ust))
r["canny_ham_40_100"] = bit(cv2.Canny(GRI, 40, 100))
F = np.fft.fft2(G64)
r["fft_genlik"] = toplamlar(np.abs(F))
for yaricap in (4, 8, 16):
    merkez = np.hypot(*np.meshgrid(np.arange(N) - N / 2, np.arange(N) - N / 2, indexing="ij"))
    for ad, ms in (("alcak", merkez <= yaricap), ("yuksek", merkez > yaricap)):
        g = np.fft.ifft2(F * np.fft.ifftshift(ms)).real
        r[f"fourier_{ad}{yaricap}"] = ondalik(g)
r["otsu"] = float(cv2.threshold(GRI, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[0])
BICIMLER = {"kare": cv2.MORPH_RECT, "arti": cv2.MORPH_CROSS, "elips": cv2.MORPH_ELLIPSE}
for ad, bicim in BICIMLER.items():
    for k in (3, 5, 7):
        e = cv2.getStructuringElement(bicim, (k, k))
        r[f"eleman_{ad}{k}"] = e.ravel().tolist()
        for islem, f in (
            ("asindir", lambda e=e: cv2.erode(IKILI, e)),
            ("genislet", lambda e=e: cv2.dilate(IKILI, e)),
            ("ac", lambda e=e: cv2.morphologyEx(IKILI, cv2.MORPH_OPEN, e)),
            ("kapa", lambda e=e: cv2.morphologyEx(IKILI, cv2.MORPH_CLOSE, e)),
        ):
            r[f"{islem}_{ad}{k}"] = bit(f())
for satir, sutun in ((4, 4), (12, 34), (28, 28), (44, 32)):
    for tol in (4, 10, 20, 40):
        maske = np.zeros((N + 2, N + 2), np.uint8)
        cv2.floodFill(GRI.copy(), maske, (sutun, satir), 0, tol, tol, 4 | cv2.FLOODFILL_FIXED_RANGE | cv2.FLOODFILL_MASK_ONLY | (1 << 8))
        r[f"bolge{satir}_{sutun}_{tol}"] = bit(maske[1:-1, 1:-1])

yol = KOK / "tests" / "veri" / "opencv-goruntu.json"
yol.parent.mkdir(exist_ok=True)
yol.write_text(json.dumps({"opencv": cv2.__version__, "sonuc": r}, separators=(",", ":")) + "\n", encoding="utf-8")
print(yol, yol.stat().st_size)
