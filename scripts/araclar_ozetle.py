"""Yapay zeka araçları ünitesinin sitedeki dosyaları: ham kayıtlardan her konu için src/lib/araclar-<konu>.json.
Karar kaydı 011.

Dosyaların biçimi 14. ünitenin prompt-<konu>.json dosyalarıyla aynıdır, böylece sitede aynı konu kurucusu kullanılır:
türler, her türün her örnek için prompt blokları, kayıtlı cevaplar ve oranlar. Bu ünitede ek olarak araç
döngülerinin adımları, aramanın sıraladığı makaleler ve konuya özel sayılar durur. Site oranları kendi
puanlamasıyla yeniden hesaplar; tests/araclar-konulari iki hesabın aynı çıktığını denetler.

Betik kayıtları yalnızca okur; kayıtsız isteği göndermez, kod görevlerinin kodunu çalıştırmaz.

Kullanım: python -I scripts/araclar_ozetle.py
"""

import json
import shutil
import struct
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

import tiktoken

sys.path.insert(0, str(Path(__file__).resolve().parent))
import araclar_plan as ap
from araclar_puanla import (
    alinti_denetimi,
    arguman_esit,
    bm25_sirala,
    gizlilik_puani,
    gomme_sirala,
    gruplar_uyar,
    kelime_hata_orani,
    maskele_kod,
)
from prompt_puanla import katla, son_sayi
from sohbet_sablonu import sablon

CIKTI = ap.KOK / "src" / "lib"
DILLER = ap.DILLER
ARAMA_ADET = 5
TEPE_SAYISI = 48

TURLER = {
    "baglam-penceresi": [("bas", "Başta", "At the start"), ("orta", "Ortada", "In the middle"), ("son", "Sonda", "At the end")],
    "belgeyle-calismak": [("kelime", "Kelime araması", "Keyword search"), ("gomme", "Gömme araması", "Embedding search")],
    "ciktiyi-dogrulamak": [("duz", "Alıntısız", "No quote"), ("alintili", "Alıntılı", "With a quote")],
    "bellek": [("not", "Bellek notu", "Memory note"), ("notlu", "Notlu sohbet", "Chat with the note"),
               ("notsuz", "Notsuz sohbet", "Chat without the note")],
    "arac-kullanimi": [("dongu", "Araçlarla", "With tools")],
    "ajanlar": [("dongu", "Araçlarla", "With tools")],
    "kod-asistanlari": [("dongu", "Araçlarla", "With tools")],
    "gorsel-ve-ses": [("gorsel", "Görsel", "Image"), ("ses", "Ses", "Audio")],
    "gizlilik": [("kod", "Kodla", "With code"), ("model", "Modelle", "With the model")],
}
# Kayıt notunda modelin adı. Sitenin metinlerinde sürüm ve boyut numarası geçmez. Karar kaydı 011, bölüm 5.
MODEL_NOTU = {
    "gorsel-ve-ses": {
        "tr": "Alibaba'nın açık ağırlıklı Qwen modelinden ve OpenAI'nin açık ağırlıklı Whisper modelinden",
        "en": "Alibaba's open-weight Qwen model and OpenAI's open-weight Whisper model",
    },
}
KOD_MASKE = {
    "tr": "Düzenli ifade: e-posta adresleri ve en az on rakamlı telefonlar [EPOSTA] ve [TELEFON] ile değiştirilir.",
    "en": "Regular expression: email addresses and phone numbers of at least seven digits become [EMAIL] and [PHONE].",
}


def tepeler(yol: str) -> list:
    """Ses dalgasının tepeleri: sesin TEPE_SAYISI eşit parçasında en yüksek genlik, en yükseğe göre 0-1 arası.
    Ses ffmpeg ile 8 kHz tek kanala çözülür; sahne dalgayı bu sayılardan çizer."""
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise RuntimeError("ffmpeg bulunamadı")
    ham = subprocess.run([ffmpeg, "-v", "error", "-i", str(ap.KOK / yol), "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                         check=True, capture_output=True).stdout
    ornek = struct.unpack(f"<{len(ham) // 2}h", ham[: len(ham) // 2 * 2])
    parca = max(1, len(ornek) // TEPE_SAYISI)
    t = [max((abs(x) for x in ornek[i * parca:(i + 1) * parca]), default=0) for i in range(TEPE_SAYISI)]
    en = max(t) or 1
    return [round(x / en, 2) for x in t]


def kayitlar() -> dict:
    return {m: ap.kayitlar(m) for m in ap.gorevler()["modeller"]}


# --- Bloklar: sahnede gösterilen prompt, son istenen isteğin mesajlarından --------------------------------------


def _soru_ayir(p: str) -> list:
    """Soru: ... satırı ve altındaki talimat iki ayrı blok."""
    satirlar = p.split("\n", 1)
    soru = satirlar[0].split(":", 1)[1].strip()
    return [["soru", soru], *([["talimat", satirlar[1]]] if len(satirlar) > 1 else [])]


def bloklar(slug: str, tur: str, ist: ap.Istek | None, oge: dict) -> list:
    if slug == "gorsel-ve-ses" and tur == "ses":
        return [["ses", oge["dosya"]]]
    if slug == "gizlilik" and tur == "kod":
        return [["kod", KOD_MASKE[oge["_dil"]]], ["mesaj", oge["metin"]]]
    g = ist.govde() if slug != "gorsel-ve-ses" else json.loads(ist.govde_metni)
    sonuc = []
    for m in g["messages"]:
        if m["role"] == "system":
            if slug == "bellek" and ":\n" in m["content"]:
                bas, not_ = m["content"].split(":\n", 1)
                sonuc += [["sistem", bas + ":"], ["not", not_]]
            else:
                sonuc.append(["sistem", m["content"]])
            continue
        if m["role"] != "user":
            continue
        if isinstance(m["content"], list):
            for p in m["content"]:
                if p["type"] == "text":
                    sonuc.append(["soru", p["text"]])
                else:
                    sonuc.append(["gorsel", p["image_url"]["url"].removeprefix("gorsel:").split("#")[0]])
            continue
        parcalar = m["content"].split("\n\n")
        if slug == "baglam-penceresi":
            # Belgenin tamamı her istekte binlerce tokendır; sahne belgeyi bir şerit olarak çizer, blok olarak
            # yalnızca araya konan bilgi cümlesi durur.
            sonuc += [["talimat", parcalar[0]], ["bilgi", oge["cumle"]], *_soru_ayir(parcalar[-1])]
        elif slug in ("belgeyle-calismak", "ciktiyi-dogrulamak"):
            sonuc.append(["talimat", parcalar[0]])
            sonuc += [["makale", p] for p in parcalar[1:-1]]
            sonuc += _soru_ayir(parcalar[-1])
        elif slug == "bellek" and tur == "not":
            sonuc += [["sohbet", parcalar[0].split("\n", 1)[1]], ["talimat", "\n\n".join(parcalar[1:])]]
        elif slug == "gizlilik":
            sonuc += [["talimat", parcalar[0]], ["mesaj", "\n\n".join(parcalar[1:]).split("\n", 1)[1]]]
        else:
            sonuc.append(["mesaj" if slug in ("arac-kullanimi", "ajanlar", "kod-asistanlari") else "soru", m["content"]])
    if g.get("tools"):
        sonuc.append(["arac", ", ".join(t["function"]["name"] for t in g["tools"])])
    return sonuc


# --- Ölçüler: src/lib/araclar.ts'deki araclarOlcusu'nun eşi --------------------------------------------------


def olcu(slug: str, tur: str, cevap: str, oge: dict, iz: dict | None) -> dict:
    if slug == "baglam-penceresi":
        return {"dogru": gruplar_uyar(cevap, oge["gruplar"])}
    if slug == "belgeyle-calismak":
        return {"dogru": gruplar_uyar(cevap, oge["gruplar"]), "bulundu": oge["makale"] in oge["bulunan"][tur]}
    if slug == "ciktiyi-dogrulamak":
        o = {"dogru": gruplar_uyar(cevap, oge["gruplar"])}
        if tur == "alintili":
            a = alinti_denetimi(cevap, oge["_kaynak"])
            o |= {"alinti": a["var"], "gercek": a["gercek"]}
        return o
    if slug == "bellek":
        if tur == "not":
            return {"puan": sum(any(k in katla(cevap) for k in b["kaliplar"]) for b in oge["bilgiler"]) / len(oge["bilgiler"])}
        return {"puan": any(k in katla(cevap) for k in oge["kullanim"])}
    if slug == "arac-kullanimi":
        ilk = next((c for a in iz["adimlar"] for c in a["cagrilar"]), None)
        b = oge["beklenen"]
        arac = ilk is not None and ilk["ad"] == b["arac"]
        return {"arac": arac, "dogru": arac and arguman_esit(ilk["a"], b["argumanlar"]), "adim": len(iz["adimlar"])}
    if slug == "ajanlar":
        b = oge["basari"]
        iadeler = [{k: i[k] for k in ("siparis_no", "urun_kodu", "neden")} for i in iz["iadeler"]]
        durum = iadeler == ([b["iade"]] if b["iade"] else [])
        metin = gruplar_uyar(cevap, b.get("cevap_gruplari") or [])
        return {"basari": iz["bitti"] and durum and metin, "adim": len(iz["adimlar"])}
    if slug == "kod-asistanlari":
        t = iz["son_test"]
        return {"gecti": t["toplam"] > 0 and t["gecti"] == t["toplam"], "adim": len(iz["adimlar"])}
    if slug == "gorsel-ve-ses":
        if tur == "gorsel":
            g = oge["gorsel"]
            if g["tur"] == "fis":
                s = son_sayi(cevap)
                return {"puan": s is not None and abs(s - g["toplam"]) < 0.005}
            return {"puan": katla(g["en_yuksek"]) in katla(cevap)}
        return {"puan": max(0.0, 1 - kelime_hata_orani(oge["ses"]["metin"], cevap))}
    if slug == "gizlilik":
        return gizlilik_puani(cevap, oge["parcalar"])
    raise ValueError(slug)


# --- Konunun öğeleri ve sitenin ihtiyaç duyduğu alanları ----------------------------------------------------


def ogeler(slug: str) -> dict:
    """Her dil için [(iş öğesinin kimliği, sitedeki özet)]."""
    if slug == "baglam-penceresi":
        s = ap.set_oku("uzun_belge")
        return {d: [{"id": b["id"], "gruplar": b["cevap_gruplari"], "cumle": b["cumle"]} for b in s["bilgiler"][d]] for d in DILLER}
    if slug in ("belgeyle-calismak", "ciktiyi-dogrulamak"):
        s = ap.set_oku("yardim")
        sonuc = {}
        for d in DILLER:
            sonuc[d] = []
            for q in s["sorular"][d]:
                o = {"id": q["id"], "makale": q["makale"], "soruTuru": q["tur"], "gruplar": q["cevap_gruplari"]}
                o["bulunan"] = {t: [m["id"] for m in ap.bulunanlar(s, d, q, t, 3)] for t in ("kelime", "gomme")}
                if slug == "ciktiyi-dogrulamak":
                    # Alıntının arandığı metin; site bunu makalelerden ve bulunan kimliklerden yeniden kurar.
                    o["_kaynak"] = kaynak_metni(s, d, o["bulunan"]["gomme"])
                sonuc[d].append(o)
        return sonuc
    if slug == "bellek":
        s = ap.set_oku("sohbet")
        return {d: [{"id": o["id"], "bilgiler": [{"ad": b["ad"], "deger": b["deger"], "kaliplar": b["kaliplar"]} for b in o["bilgiler"]],
                     "kullanim": o["kullanim_kaliplari"]} for o in s["ogeler"][d]] for d in DILLER}
    if slug == "arac-kullanimi":
        v = ap.set_oku("dukkan")
        return {d: [{"id": o["id"], "beklenen": o["beklenen"]} for o in v["istekler"][d]] for d in DILLER}
    if slug == "ajanlar":
        v = ap.set_oku("dukkan")
        return {d: [{"id": o["id"], "basari": o["basari"], "beklenen": o["beklenen_cagrilar"]} for o in v["gorevler"][d]] for d in DILLER}
    if slug == "kod-asistanlari":
        s = ap.set_oku("kod")
        return {d: [{"id": t["id"], "dosya": t["dosya"]} for t in s["gorevler"]] for d in DILLER}
    if slug == "gorsel-ve-ses":
        g = ap.set_oku("gorsel")
        s = ap.set_oku("ses")
        return {d: [{"id": f"{i + 1:02d}", "gorsel": gg, "ses": {**ss, "tepeler": tepeler(ss["dosya"])}}
                    for i, (gg, ss) in enumerate(zip(g["ogeler"][d], s["ogeler"][d], strict=True))] for d in DILLER}
    if slug == "gizlilik":
        s = ap.set_oku("kisisel")
        return {d: [{"id": o["id"], "parcalar": o["parcalar"]} for o in s["ogeler"][d]] for d in DILLER}
    raise ValueError(slug)


def kaynak_metni(s: dict, dil: str, kimlikler: list) -> str:
    metin = {m["id"]: m["metin"] for m in s["makaleler"][dil]}
    return "\n\n".join(metin[k] for k in kimlikler)


def is_ogesi(slug: str, tur: str, oge: dict) -> str:
    """Sitedeki öğenin, işin öğe kimliğine karşılığı: görsel ve ses konusunda bir öğe iki işi birleştirir."""
    if slug == "gorsel-ve-ses":
        return oge["gorsel"]["id"] if tur == "gorsel" else oge["ses"]["id"]
    return oge["id"]


def _iz_ozeti(iz: dict) -> dict:
    o = {
        "adimlar": [{"c": a["cevap"], "b": a["bitis"], "cagrilar": [{"ad": c["ad"], "a": c["argumanlar"],
                                                                    "s": json.dumps(c["sonuc"], ensure_ascii=False)} for c in a["cagrilar"]]}
                    for a in iz["adimlar"]],
        "bitti": iz["bitti"],
        "neden": iz["neden"],
    }
    if "iadeler" in iz:
        o["iadeler"] = iz["iadeler"]
    if "son_test" in iz:
        o["son_test"] = iz["son_test"]
        o["son_kod"] = iz["son_kod"]
    return o


def _iz_olcuye(iz: dict) -> dict:
    """Ölçülerin okuduğu biçim: sitedeki izin biçimiyle aynı alan adları."""
    return {"adimlar": [{"cagrilar": [{"ad": c["ad"], "a": c["a"]} for c in a["cagrilar"]]} for a in iz["adimlar"]],
            "bitti": iz["bitti"], "iadeler": iz.get("iadeler", []), "son_test": iz.get("son_test")}


def ozetle(g: dict, konu: dict, kayit: dict, isler: list) -> dict:
    slug = konu["slug"]
    metinler, sira = [], {}

    def tablo(m: str) -> int:
        if m not in sira:
            sira[m] = len(metinler)
            metinler.append(m)
        return sira[m]

    turler = TURLER[slug]
    oge_listesi = ogeler(slug)
    modeller = list(dict.fromkeys(i.model for i in isler if i.konu == slug)) or konu["modeller"]
    # Görsel ve ses konusunda iki model iki türdür; sitede tek model satırı altında durur.
    sitede_modeller = ["buyuk"] if slug == "gorsel-ve-ses" else modeller
    gizlilik_kod = slug == "gizlilik"
    if gizlilik_kod:
        sitede_modeller = ["buyuk"]
    isler_ = {(i.model, i.tur, i.dil, i.oge): i for i in isler if i.konu == slug}
    blok = {t: {d: {} for d in DILLER} for t, _, _ in turler}
    cevaplar = {m: {t: {d: {} for d in DILLER} for t, _, _ in turler} for m in sitede_modeller}
    izler = {m: {d: {} for d in DILLER} for m in sitede_modeller}
    tarihler = []
    ses_set = ap.set_oku("ses") if slug == "gorsel-ve-ses" else None

    for d in DILLER:
        for oge in oge_listesi[d]:
            for t, _, _ in turler:
                for m in sitede_modeller:
                    if slug == "gorsel-ve-ses":
                        im = "gorsel" if t == "gorsel" else "ses"
                    else:
                        im = m
                    if gizlilik_kod and t == "kod":
                        metin = ap.set_oku("kisisel")
                        asil = next(o for o in metin["ogeler"][d] if o["id"] == oge["id"])
                        blok[t][d][oge["id"]] = [[a, tablo(x)] for a, x in bloklar(slug, t, None, {**asil, "_dil": d})]
                        cevaplar[m][t][d][oge["id"]] = [{"c": maskele_kod(asil["metin"], d), "g": None, "k": None, "b": "kod"}]
                        continue
                    is_ = isler_.get((im, t, d, is_ogesi(slug, t, oge)))
                    if is_ is None:
                        raise KeyError(f"{slug}: iş yok {(im, t, d, oge['id'])}")
                    istenen = []

                    def cevap_al(ist, istenen=istenen):
                        istenen.append(ist)
                        k = kayit.get(ist.model, {}).get(ist.anahtar)
                        if k is None:
                            raise ap.Eksik(ist.model)
                        return k

                    try:
                        iz = is_.calistir(cevap_al)
                    except ap.Eksik:
                        iz = None
                    if t == "ses":
                        ozel = next(o for o in ses_set["ogeler"][d] if o["id"] == is_.oge)
                        b = bloklar(slug, t, None, ozel)
                    else:
                        # Araç döngüsünde sahne ilk isteği gösterir; sonraki istekler aynı mesajlara araç
                        # sonuçlarını ekler. Notlu sohbette ise son istek asıl sorudur.
                        dongu_mu = slug in ("arac-kullanimi", "ajanlar", "kod-asistanlari")
                        b = bloklar(slug, t, istenen[0] if dongu_mu else istenen[-1], oge)
                    if t not in blok or oge["id"] not in blok[t][d] or m == sitede_modeller[0]:
                        blok[t][d][oge["id"]] = [[a, tablo(x)] for a, x in b]
                    if iz is None:
                        cevaplar[m][t][d][oge["id"]] = [None]
                        continue
                    ks = [kayit[i.model][i.anahtar] for i in istenen]
                    tarihler += [k["tarih"][:10] for k in ks]
                    son = iz["adimlar"][-1]["cevap"] if "adimlar" in iz else iz["cevap"]
                    cevaplar[m][t][d][oge["id"]] = [{
                        "c": son,
                        "g": sum(k["token"]["giris"] or 0 for k in ks) if any(k["token"]["giris"] for k in ks) else None,
                        "k": sum(k["token"]["cikis"] or 0 for k in ks) if any(k["token"]["cikis"] for k in ks) else None,
                        "b": ks[-1]["bitis"],
                    }]
                    if "adimlar" in iz:
                        izler[m][d][oge["id"]] = _iz_ozeti(iz)

    oranlar = {}
    for m in sitede_modeller:
        for t, _, _ in turler:
            for d in DILLER:
                toplam = defaultdict(list)
                for oge in oge_listesi[d]:
                    c = cevaplar[m][t][d][oge["id"]][0]
                    if c is None:
                        continue
                    iz = izler[m][d].get(oge["id"])
                    for ad, x in olcu(slug, t, c["c"], oge, _iz_olcuye(iz) if iz else None).items():
                        toplam[ad].append(float(x))
                    toplam["cikis"].append(c["k"] or 0)
                o = {ad: sum(x) / len(x) for ad, x in toplam.items()}
                o["n"] = len(toplam["cikis"])
                oranlar[f"{m}/{t}/{d}"] = o

    veri = {
        "_not": "scripts/araclar_ozetle.py üretir; elle düzenlenmez. Karar kaydı 011.",
        "konu": slug,
        "set": slug,
        "modeller": sitede_modeller,
        "turler": [{"ad": t, "etiket": {"tr": tr, "en": en}, "ayar": {}, "sablon": {"tr": [], "en": []}, "ornek_sayisi": 0}
                   for t, tr, en in turler],
        "ogeler": {d: [{k: x for k, x in o.items() if not k.startswith("_")} for o in oge_listesi[d]] for d in DILLER},
        "metinler": metinler,
        "bloklar": blok,
        "cevaplar": cevaplar,
        "oranlar": oranlar,
        "tarih": [min(tarihler), max(tarihler)] if tarihler else None,
    }
    if any(izler[m][d] for m in izler for d in DILLER):
        veri["izler"] = izler
    if slug in MODEL_NOTU:
        veri["modelNotu"] = MODEL_NOTU[slug]
    if slug == "belgeyle-calismak":
        veri["arama"] = arama()
    if slug == "ciktiyi-dogrulamak":
        veri["makaleler"] = {d: {m["id"]: m["metin"] for m in ap.set_oku("yardim")["makaleler"][d]} for d in DILLER}
    if slug == "baglam-penceresi":
        e = tiktoken.get_encoding("o200k_harmony")
        s = ap.set_oku("uzun_belge")
        veri["belgeToken"] = {d: len(e.encode("\n\n".join(s["paragraflar"][d]))) for d in DILLER}
    return veri


def arama() -> dict:
    """Her soruda iki aramanın ilk makaleleri ve puanları; sahnenin arama adımı bunları çubuk olarak çizer."""
    s = ap.set_oku("yardim")
    v = json.loads(ap.GOMMELER.read_text(encoding="utf-8"))
    sonuc = {"kelime": {}, "gomme": {}}
    for d in DILLER:
        makaleler = [(m["id"], f"{m['baslik']}\n{m['metin']}") for m in s["makaleler"][d]]
        sonuc["kelime"][d] = {q["id"]: [[k, round(p, 4)] for k, p in bm25_sirala(makaleler, q["soru"])[:ARAMA_ADET]]
                              for q in s["sorular"][d]}
        sonuc["gomme"][d] = {q["id"]: [[k, round(p, 4)] for k, p in gomme_sirala(list(v[d]["makaleler"].items()), v[d]["sorular"][q["id"]])[:ARAMA_ADET]]
                             for q in s["sorular"][d]}
    sonuc["basliklar"] = {d: {m["id"]: m["baslik"] for m in s["makaleler"][d]} for d in DILLER}
    return sonuc


def sohbet_asistani() -> dict:
    """1. konu: model çağrılmaz. Sohbet setinin her turunda modele giden metnin token sayısı, gpt-oss'un sohbet
    şablonuyla: her tur, geçmişin tamamını yeniden gönderir."""
    e = tiktoken.get_encoding("o200k_harmony")
    s = ap.set_oku("sohbet")
    sistem = {"tr": "Sen yardımcı bir asistansın.", "en": "You are a helpful assistant."}
    sonuc = {}
    for d in DILLER:
        sonuc[d] = []
        for o in s["ogeler"][d]:
            turlar = []
            for i, m in enumerate(o["mesajlar"]):
                if m["rol"] != "user":
                    continue
                gecmis = [["system", sistem[d]]] + [[x["rol"], x["metin"]] for x in o["mesajlar"][: i + 1]]
                turlar.append(len(e.encode(sablon(gecmis), allowed_special="all")))
            sonuc[d].append({"id": o["id"], "mesajlar": [[m["rol"], m["metin"]] for m in o["mesajlar"]], "tokenlar": turlar})
    return {"_not": "scripts/araclar_ozetle.py üretir; elle düzenlenmez. Karar kaydı 011.", "sistem": sistem, "sohbetler": sonuc}


def api_verisi() -> dict:
    """11. konu: iki ünitenin kayıtlarındaki gerçek token sayıları, model başına. Sitede bu sayılarla aynı işin
    farklı fiyatlı modellerde ne tutacağı hesaplanır. Ses kayıtlarının tokenı yoktur, süreyle ücretlenir."""
    from prompt_plan import kayit_satirlari

    sonuc, gunler = {}, set()
    for unite, klasor in (("prompt", "prompt"), ("araclar", "araclar")):
        for dosya in sorted((ap.KOK / "kayitlar" / klasor).glob("*.jsonl")):
            if dosya.stem not in ("buyuk", "kucuk", "gorsel"):
                continue
            t = {"istek": 0, "giris": 0, "cikis": 0}
            for k in kayit_satirlari(dosya):
                t["istek"] += 1
                t["giris"] += k["token"]["giris"] or 0
                t["cikis"] += k["token"]["cikis"] or 0
                gunler.add(k["tarih"][:10])
            sonuc.setdefault(unite, {})[dosya.stem] = t
    return {"_not": "scripts/araclar_ozetle.py üretir; elle düzenlenmez. Karar kaydı 011.", "uniteler": sonuc,
            "gunler": sorted(gunler)}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    g = ap.gorevler()
    kayit = kayitlar()
    isler = ap.isler(g)
    yazilacak = {"araclar-sohbet-asistani.json": sohbet_asistani(), "araclar-api.json": api_verisi()}
    for konu in g["konular"]:
        yazilacak[f"araclar-{konu['slug']}.json"] = ozetle(g, konu, kayit, isler)
    for ad, veri in yazilacak.items():
        dosya = CIKTI / ad
        dosya.write_text(json.dumps(veri, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
        if "cevaplar" in veri:
            hucreler = [c for m in veri["cevaplar"].values() for t in m.values() for d in t.values() for o in d.values() for c in o]
            print(f"{dosya.relative_to(ap.KOK)}: {dosya.stat().st_size // 1024} KB, "
                  f"{sum(c is not None for c in hucreler)} cevap, {sum(c is None for c in hucreler)} eksik")
        else:
            print(f"{dosya.relative_to(ap.KOK)}: {dosya.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
