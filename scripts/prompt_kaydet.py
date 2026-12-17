"""Prompt mühendisliği ünitesinin model kayıtları: plandaki istekleri Groq'a gönderir, cevapları dosyaya ekler.
Karar kaydı 010, bölüm 2.

Kullanım:
  python -I scripts/prompt_kaydet.py --dene        ağa çıkmadan planı ve eksik kayıtları sayar
  python -I scripts/prompt_kaydet.py               eksik istekleri gönderir
  python -I scripts/prompt_kaydet.py --en-cok 20   bu çalıştırmada en çok 20 istek
  pythonw -I scripts/prompt_kaydet.py --log kayitlar/prompt/calisma.log   zamanlanmış görevin çalıştırması

Anahtar kökteki .env dosyasında GROQ_API_KEY olarak durur. Kayıtlar kayitlar/prompt/<model>.jsonl dosyalarına
satır satır eklenir; betik kaldığı yerden sürer, aynı istek ikinci kez gönderilmez. Bir modelin günlük sınırı
dolunca o model bırakılır, öteki sürer; ertesi gün betik yeniden çalıştırılır. Yeni bağımlılık yoktur.
"""

import argparse
import http.client
import json
import os
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prompt_plan import KOK, benzersiz, kayit_satirlari, plan

ADRES = "https://api.groq.com/openai/v1/chat/completions"
KAYITLAR = KOK / "kayitlar" / "prompt"
# Ücretsiz katmanda iki modelin sınırı: dakikada 10 istek ve 8 bin token, günde 100 istek ve 200 bin token.
# 2026-12-15'te hesabın Limits sayfasında görüldü. Bir istekten sonra, kullandığı token sayısının dakika sınırındaki
# payı kadar beklenir; en az 6,5 saniye, böylece dakikada 10 istek de aşılmaz.
DAKIKA_TOKEN = 8000
EN_AZ_ARA = 6.5
DENEME = 6


def anahtari_oku() -> str:
    dosya = KOK / ".env"
    if dosya.exists():
        for satir in dosya.read_text(encoding="utf-8").splitlines():
            satir = satir.strip()
            if satir and not satir.startswith("#") and "=" in satir:
                ad, deger = satir.split("=", 1)
                if ad.strip() == "GROQ_API_KEY" and deger.strip():
                    return deger.strip().strip('"').strip("'")
    deger = os.environ.get("GROQ_API_KEY", "")
    if not deger:
        raise SystemExit("GROQ_API_KEY yok: kökteki .env dosyasına GROQ_API_KEY=... satırını ekle.")
    return deger


def kayit_dosyasi(model: str) -> Path:
    return KAYITLAR / f"{model}.jsonl"


def kayitli_anahtarlar(model: str) -> set:
    return {k["anahtar"] for k in kayit_satirlari(kayit_dosyasi(model))}


class GunlukSinir(Exception):
    pass


def gonder(istek, anahtar: str) -> dict:
    """İsteği gönderir. Dakika sınırına takılırsa bekleyip yeniden dener; günlük sınırda GunlukSinir fırlatır."""
    veri = json.dumps(istek.govde(), ensure_ascii=False).encode("utf-8")
    basliklar = {
        "Authorization": f"Bearer {anahtar}",
        "Content-Type": "application/json",
        "User-Agent": "neuron101-kayit",
    }
    for deneme in range(DENEME):
        talep = urllib.request.Request(ADRES, data=veri, headers=basliklar, method="POST")
        try:
            with urllib.request.urlopen(talep, timeout=180) as yanit:
                return json.loads(yanit.read().decode("utf-8"))
        except urllib.error.HTTPError as h:
            govde = h.read().decode("utf-8", "replace")
            if h.code == 429:
                kucuk = govde.lower()
                if "per day" in kucuk or "(rpd)" in kucuk or "(tpd)" in kucuk:
                    raise GunlukSinir(govde) from None
                bekle = float(h.headers.get("retry-after") or 15)
                print(f"  dakika sınırı, {bekle:.0f} sn bekleniyor")
                time.sleep(bekle + 1)
                continue
            if h.code >= 500:
                time.sleep(10 * (deneme + 1))
                continue
            # 400 gibi bir hata isteğin kendisindedir; yeniden denemek aynı sonucu verir.
            raise RuntimeError(f"HTTP {h.code}: {govde[:500]}") from None
        except (OSError, http.client.HTTPException) as h:
            # URLError ve zaman aşımı da OSError'dır; cevap okunurken kopan bağlantı da yeniden denenir.
            print(f"  bağlantı hatası: {h!r}; yeniden denenecek")
            time.sleep(10 * (deneme + 1))
    raise RuntimeError(f"{DENEME} denemede cevap alınamadı")


def kayit_satiri(istek, yanit: dict) -> dict:
    secim = yanit["choices"][0]
    mesaj = secim["message"]
    kullanim = yanit.get("usage", {})
    return {
        "anahtar": istek.anahtar,
        "model": istek.model_kimligi,
        "konu": istek.konu,
        "tur": istek.tur,
        "oge": istek.oge,
        "dil": istek.dil,
        "tekrar": istek.tekrar,
        "istek": {
            "mesajlar": [list(m) for m in istek.mesajlar],
            "sicaklik": istek.sicaklik,
            "efor": istek.efor,
            "cevap_siniri": istek.cevap_siniri,
        },
        "cevap": mesaj.get("content") or "",
        "akil_yurutme": mesaj.get("reasoning") or "",
        "bitis": secim.get("finish_reason"),
        "token": {"giris": kullanim.get("prompt_tokens"), "cikis": kullanim.get("completion_tokens")},
        "tarih": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def ozet(eksikler: list, toplam: list) -> None:
    say_toplam = Counter((i.model, i.konu) for i in toplam)
    say_eksik = Counter((i.model, i.konu) for i in eksikler)
    for model in sorted({m for m, _ in say_toplam}):
        print(f"{model}:")
        for (m, konu), n in say_toplam.items():
            if m == model:
                print(f"  {konu:20} {n:5} istek, {say_eksik[(m, konu)]:5} eksik")
        print(f"  {'toplam':20} {sum(n for (m, _), n in say_toplam.items() if m == model):5} istek, "
              f"{sum(n for (m, _), n in say_eksik.items() if m == model):5} eksik")


def kilitle():
    """Aynı anda iki çalıştırma aynı isteği iki kez göndermesin diye kayıt klasöründe bir kilit tutar.
    Kilit işletim sisteminindir: süreç nasıl biterse bitsin kalkar, geride bayat kilit kalmaz."""
    KAYITLAR.mkdir(parents=True, exist_ok=True)
    f = (KAYITLAR / ".kilit").open("a+b")
    try:
        if sys.platform == "win32":
            import msvcrt

            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        raise SystemExit("başka bir kayıt çalıştırması sürüyor; o bitince yeniden dene") from None
    return f


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dene", action="store_true", help="ağa çıkmadan planı ve eksikleri say")
    ap.add_argument("--en-cok", type=int, default=0, help="bu çalıştırmada en çok bu kadar istek")
    ap.add_argument("--model", choices=["buyuk", "kucuk"], help="yalnızca bu model")
    ap.add_argument("--log", type=Path, help="çıktıyı bu dosyanın sonuna yaz; zamanlanmış görev pencere açmadan çalışır")
    a = ap.parse_args()

    if a.log:
        # pythonw ile çalışınca konsol yoktur; çıktı ve hatalar günlük dosyasına gider.
        sys.stdout = sys.stderr = a.log.open("a", encoding="utf-8", buffering=1)
        print(f"\n--- {datetime.now().strftime('%Y-%m-%d %H:%M')} ---")
    else:
        # -I ile PYTHONIOENCODING okunmaz; Windows konsolunda Türkçe harfler bozulmasın diye çıktı UTF-8'e sabitlenir.
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    kilit = None if a.dene else kilitle()  # noqa: F841, süreç boyunca açık kalmalı

    istekler = benzersiz(plan())
    if a.model:
        istekler = [i for i in istekler if i.model == a.model]
    kayitli = {m: kayitli_anahtarlar(m) for m in {i.model for i in istekler}}
    eksikler = [i for i in istekler if i.anahtar not in kayitli[i.model]]
    ozet(eksikler, istekler)
    if a.dene or not eksikler:
        return

    anahtar = anahtari_oku()
    KAYITLAR.mkdir(parents=True, exist_ok=True)
    # İki modelin sınırları ayrıdır: istekler sırayla iki modele dağıtılır, her model kendi aralığını bekler.
    kuyruk = {m: [i for i in eksikler if i.model == m] for m in kayitli}
    sonraki = {m: 0.0 for m in kuyruk}
    gonderilen = 0
    atlanan = 0
    try:
        while any(kuyruk.values()):
            if a.en_cok and gonderilen >= a.en_cok:
                break
            model = min((m for m in kuyruk if kuyruk[m]), key=lambda m: sonraki[m])
            time.sleep(max(0.0, sonraki[model] - time.monotonic()))
            istek = kuyruk[model][0]
            try:
                yanit = gonder(istek, anahtar)
            except GunlukSinir:
                print(f"{model}: günlük sınır doldu, {len(kuyruk[model])} istek yarına kaldı")
                kuyruk[model] = []
                continue
            except RuntimeError as h:
                # Kalıcı bir hata yalnızca bu isteği atlar; kalan istekler sürer. Atlanan istek kaydedilmediği için
                # bir sonraki çalıştırmada yeniden denenir ve günlükte görünür.
                print(f"HATA {model} {istek.konu}/{istek.tur}/{istek.oge}/{istek.dil}#{istek.tekrar}: {h}")
                kuyruk[model].pop(0)
                atlanan += 1
                sonraki[model] = time.monotonic() + EN_AZ_ARA
                continue
            try:
                satir = kayit_satiri(istek, yanit)
            except (KeyError, IndexError, TypeError) as h:
                print(f"HATA {model} {istek.konu}/{istek.tur}/{istek.oge}/{istek.dil}#{istek.tekrar}: beklenmeyen yanıt, {h!r}")
                kuyruk[model].pop(0)
                atlanan += 1
                sonraki[model] = time.monotonic() + EN_AZ_ARA
                continue
            with kayit_dosyasi(model).open("a", encoding="utf-8", newline="\n") as f:
                f.write(json.dumps(satir, ensure_ascii=False) + "\n")
            kuyruk[model].pop(0)
            gonderilen += 1
            kullanilan = (satir["token"]["giris"] or 0) + (satir["token"]["cikis"] or 0)
            sonraki[model] = time.monotonic() + max(EN_AZ_ARA, kullanilan / DAKIKA_TOKEN * 60)
            print(f"{model} {istek.konu}/{istek.tur}/{istek.oge}/{istek.dil}#{istek.tekrar}: "
                  f"{kullanilan} token, {satir['bitis']}")
    except KeyboardInterrupt:
        print("durduruldu; kayıtlar korunuyor")
    print(f"bu çalıştırmada {gonderilen} istek kaydedildi" + (f", {atlanan} istek hata yüzünden atlandı" if atlanan else ""))


if __name__ == "__main__":
    main()
