"""Yapay zeka araçları ünitesinin model kayıtları. Karar kaydı 011, bölüm 4 ve 8.

Kullanım:
  python -I scripts/araclar_kaydet.py --dene        ağa çıkmadan işleri ve eksikleri sayar
  python -I scripts/araclar_kaydet.py               eksik istekleri gönderir
  python -I scripts/araclar_kaydet.py --en-cok 20   bu çalıştırmada en çok 20 istek
  pythonw -I scripts/araclar_kaydet.py --log kayitlar/araclar/calisma.log   zamanlanmış görevin çalıştırması

14. ünitenin kayıt betiğiyle aynı anahtarı, aynı kilidi ve aynı bekleme kuralını kullanır. Bir modelin 14. ünitede
eksik isteği varsa o model burada kullanılmaz: 14. ünite önce biter. Kayıtlar kayitlar/araclar/<model>.jsonl
dosyalarına eklenir. Kod görevlerinde modelin yazdığı kod yalnızca bu betikte, araclar_kod.py'deki denetimden
geçerek çalışır.
"""

import argparse
import http.client
import json
import sys
import time
import urllib.error
import urllib.request
import uuid
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import araclar_plan as ap
import prompt_kaydet as pk
from prompt_plan import benzersiz, plan


class Atla(Exception):
    """Bu işin bir isteği kalıcı bir hata verdi; iş bu çalıştırmada bırakılır, ertesi gün yeniden denenir."""


def kayit_satiri(ist: ap.Istek, yanit: dict) -> dict:
    secim = yanit["choices"][0]
    m = secim["message"]
    kullanim = yanit.get("usage", {})
    return {
        "anahtar": ist.anahtar,
        "model": ist.model_kimligi,
        "konu": ist.konu,
        "tur": ist.tur,
        "oge": ist.oge,
        "dil": ist.dil,
        "istek": json.loads(ist.govde_metni),
        "mesaj": {
            "content": m.get("content") or "",
            "reasoning": m.get("reasoning") or "",
            "tool_calls": m.get("tool_calls") or [],
        },
        "bitis": secim.get("finish_reason"),
        "token": {"giris": kullanim.get("prompt_tokens"), "cikis": kullanim.get("completion_tokens")},
        "tarih": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def bozuk_cagri_satiri(ist: ap.Istek, hata: str) -> dict:
    """Groq, modelin yazdığı araç çağrısı ayrıştırılamayınca 400 tool_use_failed döner. Bu modelin bir hatasıdır
    ve ölçüme girer: kayda başarısız bir cevap olarak yazılır, istek yeniden gönderilmez."""
    satir = kayit_satiri(ist, {"choices": [{"message": {"content": hata}, "finish_reason": "tool_use_failed"}]})
    return satir


SES_ADRESI = "https://api.groq.com/openai/v1/audio/transcriptions"


def gonder_ses(ist: ap.Istek, anahtar: str) -> dict:
    """Whisper isteği: ses dosyası çok parçalı form olarak gider. Cevap sohbet cevabının biçimine çevrilir, kayıt
    satırı aynı kalır."""
    g = json.loads(ist.govde_metni)
    yol = g["dosya"].removeprefix("ses:").split("#")[0]
    sinir = uuid.uuid4().hex
    parcalar = []
    for ad, deger in (("model", ist.model_kimligi), ("language", g["language"]),
                      ("response_format", g["response_format"]), ("temperature", str(g["temperature"]))):
        parcalar.append(f'--{sinir}\r\nContent-Disposition: form-data; name="{ad}"\r\n\r\n{deger}\r\n'.encode())
    parcalar.append(f'--{sinir}\r\nContent-Disposition: form-data; name="file"; filename="{Path(yol).name}"\r\n'
                    f"Content-Type: audio/mpeg\r\n\r\n".encode() + (ap.KOK / yol).read_bytes() + b"\r\n")
    parcalar.append(f"--{sinir}--\r\n".encode())
    basliklar = {"Authorization": f"Bearer {anahtar}", "User-Agent": "neuron101-kayit",
                 "Content-Type": f"multipart/form-data; boundary={sinir}"}
    for deneme in range(pk.DENEME):
        talep = urllib.request.Request(SES_ADRESI, data=b"".join(parcalar), headers=basliklar, method="POST")
        try:
            with urllib.request.urlopen(talep, timeout=180) as yanit:
                metin = json.loads(yanit.read().decode("utf-8"))["text"]
            return {"choices": [{"message": {"content": metin}, "finish_reason": "stop"}], "usage": {}}
        except urllib.error.HTTPError as h:
            govde = h.read().decode("utf-8", "replace")
            if h.code == 429:
                if "per day" in govde.lower() or "(rpd)" in govde.lower() or "(asd)" in govde.lower():
                    raise pk.GunlukSinir(govde) from None
                time.sleep(float(h.headers.get("retry-after") or 15) + 1)
                continue
            if h.code >= 500:
                time.sleep(10 * (deneme + 1))
                continue
            raise RuntimeError(f"HTTP {h.code}: {govde[:500]}") from None
        except (OSError, http.client.HTTPException):
            # URLError ve zaman aşımı da OSError'dır; cevap okunurken kopan bağlantı, ConnectionResetError ya da
            # IncompleteRead gibi, aynı şekilde yeniden denenir.
            time.sleep(10 * (deneme + 1))
    raise RuntimeError(f"{pk.DENEME} denemede cevap alınamadı")


def prompt_eksikleri() -> set:
    """14. ünitede eksik isteği olan modeller."""
    istekler = benzersiz(plan())
    kayitli = {m: pk.kayitli_anahtarlar(m) for m in {i.model for i in istekler}}
    return {i.model for i in istekler if i.anahtar not in kayitli[i.model]}


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--dene", action="store_true", help="ağa çıkmadan işleri ve eksikleri say")
    a.add_argument("--en-cok", type=int, default=0, help="bu çalıştırmada en çok bu kadar istek")
    a.add_argument("--log", type=Path, help="çıktıyı bu dosyanın sonuna yaz")
    a = a.parse_args()

    if a.log:
        sys.stdout = sys.stderr = a.log.open("a", encoding="utf-8", buffering=1)
        print(f"\n--- {datetime.now().strftime('%Y-%m-%d %H:%M')} ---")
    else:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    kilit = None if a.dene else pk.kilitle()  # noqa: F841, süreç boyunca açık kalmalı

    g = ap.gorevler()
    kayitlar = {m: ap.kayitlar(m) for m in g["modeller"]}
    bekleyen = prompt_eksikleri()
    dolu: set = set()
    anahtar = None
    sonraki: dict = {}
    sayac = {"gonderilen": 0, "atlanan": 0}

    def cevap_al(ist: ap.Istek) -> dict:
        nonlocal anahtar
        k = kayitlar[ist.model].get(ist.anahtar)
        if k is not None:
            return k
        if a.dene or ist.model in dolu or ist.model in bekleyen:
            raise ap.Eksik(ist.model)
        if a.en_cok and sayac["gonderilen"] >= a.en_cok:
            raise ap.Eksik(ist.model)
        anahtar = anahtar or pk.anahtari_oku()
        time.sleep(max(0.0, sonraki.get(ist.model, 0.0) - time.monotonic()))
        try:
            yanit = gonder_ses(ist, anahtar) if ist.model == "ses" else pk.gonder(ist, anahtar)
            satir = kayit_satiri(ist, yanit)
        except pk.GunlukSinir:
            print(f"{ist.model}: günlük sınır doldu")
            dolu.add(ist.model)
            raise ap.Eksik(ist.model) from None
        except RuntimeError as h:
            if "tool_use_failed" not in str(h):
                print(f"HATA {ist.model} {ist.konu}/{ist.tur}/{ist.oge}/{ist.dil}: {h}")
                sonraki[ist.model] = time.monotonic() + pk.EN_AZ_ARA
                raise Atla from None
            satir = bozuk_cagri_satiri(ist, str(h))
        except (KeyError, IndexError, TypeError) as h:
            print(f"HATA {ist.model} {ist.konu}/{ist.tur}/{ist.oge}/{ist.dil}: beklenmeyen yanıt, {h!r}")
            raise Atla from None
        ap.satir_ekle(ap.KAYITLAR / f"{ist.model}.jsonl", satir)
        kayitlar[ist.model][ist.anahtar] = satir
        sayac["gonderilen"] += 1
        kullanilan = (satir["token"]["giris"] or 0) + (satir["token"]["cikis"] or 0)
        sonraki[ist.model] = time.monotonic() + max(pk.EN_AZ_ARA, kullanilan / pk.DAKIKA_TOKEN * 60)
        print(f"{ist.model} {ist.konu}/{ist.tur}/{ist.oge}/{ist.dil}: {kullanilan} token, {satir['bitis']}")
        return satir

    tamam, eksik = Counter(), Counter()
    hazirlik = set()
    try:
        for is_ in ap.isler(g, kod_calistirabilir=not a.dene):
            try:
                is_.calistir(cevap_al)
                tamam[(is_.model, is_.konu)] += 1
            except ap.Eksik:
                eksik[(is_.model, is_.konu)] += 1
            except ap.Hazirlik as h:
                hazirlik.add(str(h))
                eksik[(is_.model, is_.konu)] += 1
            except Atla:
                sayac["atlanan"] += 1
                eksik[(is_.model, is_.konu)] += 1
    except KeyboardInterrupt:
        print("durduruldu; kayıtlar korunuyor")

    for model in sorted({m for m, _ in tamam | eksik}):
        print(f"{model}:" + (" 14. ünite bitene kadar bekliyor" if model in bekleyen else ""))
        for konu in dict.fromkeys(k for m, k in [*tamam, *eksik] if m == model):
            print(f"  {konu:20} {tamam[(model, konu)]:4} iş tamam, {eksik[(model, konu)]:4} eksik")
    for h in sorted(hazirlik):
        print(f"hazır değil: {h}")
    if not a.dene:
        print(f"bu çalıştırmada {sayac['gonderilen']} istek kaydedildi"
              + (f", {sayac['atlanan']} iş hata yüzünden atlandı" if sayac["atlanan"] else ""))


if __name__ == "__main__":
    main()
