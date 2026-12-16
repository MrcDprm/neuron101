"""tests/araclar-gorevleri.test.ts'in çalıştırdığı denetimler. Ağa çıkmaz, kayıt dosyalarına yazmaz; sonucu tek bir
JSON olarak yazar. Yalnızca standart kütüphane kullanır, CI'da da çalışır.

Kullanım: python -I tests/py/araclar_denetim.py
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import araclar_kod
import araclar_plan as ap
from araclar_dukkan import Dukkan


def is_sayilari() -> dict:
    sayi = {}
    for i in ap.isler():
        sayi[i.model] = sayi.get(i.model, 0) + 1
    return sayi


def dukkan_setleri() -> list:
    """Her ajan görevinde beklenen çağrılar sırayla çalışınca beklenen iade açılmalı; açılmaması gereken görevde
    hiçbir iade açılmamalı. Her araç isteğinde beklenen araç tanımlı olmalı."""
    v = ap.set_oku("dukkan")
    sorunlar = []
    for d in ap.DILLER:
        for g in v["gorevler"][d]:
            dk = Dukkan(v, d)
            for c in g["beklenen_cagrilar"]:
                dk.cagir(c["arac"], json.dumps(c["argumanlar"], ensure_ascii=False))
            iadeler = [{k: i[k] for k in ("siparis_no", "urun_kodu", "neden")} for i in dk.iadeler]
            if iadeler != ([g["basari"]["iade"]] if g["basari"]["iade"] else []):
                sorunlar.append(f"{d} {g['id']}: {iadeler}")
        adlar = {a["ad"] for a in v["araclar"]}
        sorunlar += [f"{d} {a['id']}: araç yok" for a in v["istekler"][d] if a["beklenen"]["arac"] not in adlar]
    return sorunlar


def dongu_tekrari() -> dict:
    """Uydurma bir model ajan görevini üç adımda bitirir; aynı iş ikinci kez yalnızca kayıttan okunarak oynatılınca
    iz birebir aynı çıkmalı. Site izleri böyle kurar: model yeniden çağrılmaz."""
    v = ap.set_oku("dukkan")
    g = v["gorevler"]["tr"][0]
    is_ = next(i for i in ap.isler() if i.konu == "ajanlar" and i.oge == g["id"] and i.dil == "tr" and i.model == "buyuk")
    cagrilar = g["beklenen_cagrilar"]
    kayit = {}

    def model(ist):
        adim = sum(m["role"] == "tool" for m in ist.govde()["messages"])
        if adim < len(cagrilar):
            c = cagrilar[adim]
            mesaj = {"content": "", "tool_calls": [{"id": f"c{adim}", "type": "function", "function": {
                "name": c["arac"], "arguments": json.dumps(c["argumanlar"], ensure_ascii=False)}}]}
            k = {"mesaj": mesaj, "bitis": "tool_calls"}
        else:
            k = {"mesaj": {"content": "İade kaydınız açıldı.", "tool_calls": None}, "bitis": "stop"}
        kayit[ist.anahtar] = k
        return k

    ilk = is_.calistir(model)
    ikinci = is_.calistir(ap.kayittan({"buyuk": kayit}))
    return {"ayni": ilk == ikinci, "adim": len(ilk["adimlar"]), "bitti": ilk["bitti"],
            "iade": [i["iade_no"] for i in ilk["iadeler"]], "istek": len(kayit)}


KACIS = "def test_kacis():\n    assert ().__class__.__base__.__subclasses__()\n"


def korumali_alan() -> dict:
    # Sonsuz döngü durumu testte uzun sürmesin diye süre kısaltılır; sınırın işlediği yine görülür.
    araclar_kod.SURE = 2
    s = ap.set_oku("kod")
    gorevler = [{"id": t["id"], "hatali": araclar_kod.calistir(t["kod"], t["testler"]),
                 "duzeltilmis": araclar_kod.calistir(t["duzeltilmis"], t["testler"])} for t in s["gorevler"]]
    redler = {ad: araclar_kod.calistir(kod, "def test_bos():\n    pass\n").get("red") for ad, kod in {
        "import": "import os\n",
        "kacis": KACIS,
        "open": "x = open('kod.py').read()\n",
        "dongu": "def test_sonsuz():\n    while True:\n        pass\n",
        "sozdizimi": "def (:\n",
    }.items()}
    # Denetim gevşetilince aynı kaçış kodu çalışır: korumayı sağlayan denetimin kendisidir, test boşa geçmiyor.
    asil = araclar_kod.denetle
    araclar_kod.denetle = lambda _kaynak: None
    try:
        gevsek = araclar_kod.calistir(KACIS, "")
    finally:
        araclar_kod.denetle = asil
    return {"gorevler": gorevler, "redler": redler, "gevsek": gevsek}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps({"isler": is_sayilari(), "dukkan": dukkan_setleri(), "dongu": dongu_tekrari(),
                      "kod": korumali_alan()}, ensure_ascii=False))
