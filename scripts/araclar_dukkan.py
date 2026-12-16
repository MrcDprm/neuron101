"""Levha Kırtasiye'nin dört aracı: araç kullanımı ve ajanlar konularında modelin çağırdığı fonksiyonlar.
Karar kaydı 011, bölüm 2 ve 4.

Veri scripts/araclar_setleri/dukkan.json'dadır. Fonksiyonlar ağa ve dosyaya çıkmaz, yalnızca bu veriyle çalışır;
kayıt betiği modelin çağrısını burada çalıştırır. Site fonksiyonları çalıştırmaz, sonuçları kayıttan gösterir.
"""

import json
from datetime import date
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
VERI = KOK / "scripts" / "araclar_setleri" / "dukkan.json"
UCRETSIZ_KARGO = 750
KARGO = 60
IADE_KARGO = 45
IADE_GUN = 14


def veri() -> dict:
    return json.loads(VERI.read_text(encoding="utf-8"))


def arac_tanimlari(v: dict, dil: str) -> list:
    """Groq'un OpenAI biçimindeki tools parametresi; açıklamalar sayfanın dilinde."""
    tanimlar = []
    for a in v["araclar"]:
        ozellikler = {
            ad: {k: d for k, d in p.items() if not k.startswith("description_")}
            | {"description": p[f"description_{dil}"]}
            for ad, p in a["parametreler"]["properties"].items()
        }
        tanimlar.append({
            "type": "function",
            "function": {
                "name": a["ad"],
                "description": a["aciklama"][dil],
                "parameters": {**a["parametreler"], "properties": ozellikler},
            },
        })
    return tanimlar


class Dukkan:
    """Bir görev boyunca dükkanın durumu: açılan iade kayıtları burada birikir."""

    def __init__(self, v: dict, dil: str):
        self.v = v
        self.dil = dil
        self.bugun = date.fromisoformat(v["bugun"])
        self.urunler = {u["urun_kodu"]: u for u in v["urunler"]}
        self.siparisler = {s["siparis_no"]: s for s in v["siparisler"]}
        self.iadeler = []

    def _hata(self, tr: str, en: str) -> dict:
        return {"hata": tr if self.dil == "tr" else en}

    def stok_sorgula(self, urun_kodu: str) -> dict:
        u = self.urunler.get(str(urun_kodu).strip().upper())
        if u is None:
            return self._hata("Bu kodda ürün yok.", "No product with this code.")
        return {"urun_kodu": u["urun_kodu"], "ad": u["ad"][self.dil], "stok": u["stok"], "fiyat": u["fiyat"]}

    def kargo_ucreti(self, sehir: str, sepet_tutari) -> dict:
        if isinstance(sepet_tutari, bool) or not isinstance(sepet_tutari, (int, float)) or sepet_tutari < 0:
            return self._hata("Sepet tutarı sayı olmalı.", "The basket total must be a number.")
        istanbul = str(sehir).strip().casefold() in {"istanbul", "i̇stanbul"}
        return {"ucret": 0 if sepet_tutari >= UCRETSIZ_KARGO else KARGO, "teslim_gun": 1 if istanbul else 3}

    def siparis_durumu(self, siparis_no: str) -> dict:
        s = self.siparisler.get(str(siparis_no).strip())
        if s is None:
            return self._hata("Bu numarada sipariş yok.", "No order with this number.")
        return {k: s[k] for k in ("siparis_no", "durum", "urunler", "teslim_tarihi", "kisiye_ozel")}

    def iade_kaydi_ac(self, siparis_no: str, urun_kodu: str, neden: str) -> dict:
        s = self.siparisler.get(str(siparis_no).strip())
        if s is None:
            return self._hata("Bu numarada sipariş yok.", "No order with this number.")
        if neden not in ("kusurlu", "vazgectim"):
            return self._hata("Neden kusurlu ya da vazgectim olmalı.", "The reason must be kusurlu or vazgectim.")
        if s["durum"] != "teslim_edildi" or not s["teslim_tarihi"]:
            return self._hata("Sipariş henüz teslim edilmedi.", "The order has not been delivered yet.")
        kod = str(urun_kodu).strip().upper()
        if all(u["urun_kodu"] != kod for u in s["urunler"]):
            return self._hata("Bu ürün siparişte yok.", "This product is not in the order.")
        if s["kisiye_ozel"]:
            return self._hata("Kişiye özel baskılı ürünler iade edilmez.", "Personalised printed items cannot be returned.")
        if (self.bugun - date.fromisoformat(s["teslim_tarihi"])).days > IADE_GUN:
            return self._hata("İade süresi olan 14 gün geçti.", "The 14 day return period has passed.")
        kayit = {"iade_no": f"IA-{len(self.iadeler) + 1:03d}", "ucret": 0 if neden == "kusurlu" else IADE_KARGO}
        self.iadeler.append({"siparis_no": s["siparis_no"], "urun_kodu": kod, "neden": neden, **kayit})
        return kayit

    def cagir(self, ad: str, argumanlar: str) -> dict:
        """Modelin yazdığı çağrıyı çalıştırır. Argümanlar modelin ürettiği JSON metnidir: bozuk olabilir, eksik
        ya da fazla alan içerebilir; hepsi modele okunur bir hata olarak döner, betik çökmez."""
        fonksiyonlar = {
            "stok_sorgula": self.stok_sorgula,
            "kargo_ucreti": self.kargo_ucreti,
            "siparis_durumu": self.siparis_durumu,
            "iade_kaydi_ac": self.iade_kaydi_ac,
        }
        f = fonksiyonlar.get(ad)
        if f is None:
            return self._hata(f"{ad} adında araç yok.", f"There is no tool named {ad}.")
        try:
            a = json.loads(argumanlar or "{}")
        except ValueError:
            return self._hata("Argümanlar geçerli JSON değil.", "The arguments are not valid JSON.")
        if not isinstance(a, dict):
            return self._hata("Argümanlar bir nesne olmalı.", "The arguments must be an object.")
        try:
            return f(**a)
        except TypeError:
            return self._hata("Argümanlar eksik ya da fazla.", "Missing or unexpected arguments.")
