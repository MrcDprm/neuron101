"""Sohbet şablonu konusunun verisi: örnek konuşmalar gpt-oss'un sohbet şablonuyla tek metne, sonra tokenlara çevrilir.
Karar kaydı 010, 1. konu. Çıktı: src/lib/sohbet-sablonu.json.

Şablon OpenAI'nin harmony biçimidir. Sağlayıcı her isteğin başına kendi sistem mesajını koyar; API'de system rolüyle
gönderilen metin şablonda developer mesajı olur, hiç gönderilmezse developer mesajı boş kalır. Bu betik şablonu elle
kurar; kayıtlı isteklerde Groq'un saydığı giriş tokenlarıyla aynı sayıyı verdiği betiğin sonunda denetlenir.
Tokenlayıcı gpt-oss'un açık tokenlayıcısıdır, tiktoken'daki o200k_harmony.

Kullanım: python -I scripts/sohbet_sablonu.py
"""

import json
import sys
from pathlib import Path

import tiktoken

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prompt_defter import _kod, _md, _python

KOK = Path(__file__).resolve().parent.parent
CIKTI = KOK / "src" / "lib" / "sohbet-sablonu.json"
DEFTER = KOK / "icerik" / "14-prompt" / "sohbet-sablonu" / "defter.ipynb"
# Kayıtların alındığı gün; tarih satırının token sayısı günden güne değişmez.
TARIH = "2026-12-15"

SISTEM = (
    "<|start|>system<|message|>You are ChatGPT, a large language model trained by OpenAI.\n"
    "Knowledge cutoff: 2024-06\n"
    "Current date: {tarih}\n\n"
    "Reasoning: {efor}\n\n"
    "# Valid channels: analysis, commentary, final. Channel must be included for every message.<|end|>"
)

METINLER = {
    "tr": {
        "sistem": "Sen Levha Kırtasiye'nin müşteri asistanısın. Kısa ve kibar cevap ver.",
        "soru": "Pazar günü açık mısınız?",
        "cevap": "Hayır, pazar günü kapalıyız. Cumartesi 10:00 ile 17:00 arası açığız.",
        "soru2": "Peki iade için kargo ücreti ne kadar?",
    },
    "en": {
        "sistem": "You are the customer assistant of Levha Stationery. Answer briefly and politely.",
        "soru": "Are you open on Sunday?",
        "cevap": "No, we are closed on Sunday. On Saturday we are open from 10:00 to 17:00.",
        "soru2": "And how much is return shipping?",
    },
}


def konusmalar(dil: str) -> list:
    m = METINLER[dil]
    return [
        [["user", m["soru"]]],
        [["system", m["sistem"]], ["user", m["soru"]]],
        [["system", m["sistem"]], ["user", m["soru"]], ["assistant", m["cevap"]], ["user", m["soru2"]]],
    ]


def sablon(mesajlar: list, efor: str = "low", tarih: str = TARIH) -> str:
    """Mesajlar harmony şablonunda: sağlayıcının sistem mesajı, developer mesajı, sonra sırayla mesajlar. Önceki
    asistan cevapları final kanalıyla yazılır; metin, modelin cevabına başlayacağı başlıkla biter."""
    s = SISTEM.format(tarih=tarih, efor=efor)
    talimat = [m for r, m in mesajlar if r == "system"]
    s += "<|start|>developer<|message|>" + (f"# Instructions\n\n{talimat[0]}" if talimat else "") + "<|end|>"
    for rol, metin in mesajlar:
        if rol == "user":
            s += f"<|start|>user<|message|>{metin}<|end|>"
        elif rol == "assistant":
            s += f"<|start|>assistant<|channel|>final<|message|>{metin}<|end|>"
    return s + "<|start|>assistant"


def tokenlar(metin: str, e) -> list:
    """Her token kimliği ve metniyle. Bir harfin baytları iki tokena bölünebilir; o zaman parçalar � olarak görünür."""
    return [[t, e.decode_single_token_bytes(t).decode("utf-8", errors="replace")] for t in e.encode(metin, allowed_special="all")]


def denetle(e) -> None:
    """Kayıtlı her prompt türünün ilk isteğinde şablonun token sayısı Groq'un saydığıyla aynı olmalı."""
    gorulen = set()
    for dosya in sorted((KOK / "kayitlar" / "prompt").glob("*.jsonl")):
        for satir in dosya.read_text(encoding="utf-8").splitlines():
            k = json.loads(satir)
            if (k["konu"], k["tur"]) in gorulen or k["token"]["giris"] is None:
                continue
            gorulen.add((k["konu"], k["tur"]))
            n = len(e.encode(sablon(k["istek"]["mesajlar"], k["istek"]["efor"]), allowed_special="all"))
            if n != k["token"]["giris"]:
                raise SystemExit(f"{k['konu']}/{k['tur']}: şablon {n} token, Groq {k['token']['giris']}")
    print(f"{len(gorulen)} prompt türünde şablonun token sayısı Groq'unkiyle aynı")


PARCALAR = '''def ozel_mi(m):
    return m.startswith("<|") and m.endswith("|>")


def parcalar(tokenlar):
    """Sağlayıcının sistem mesajı, şablonun işaretleri ve rol adları, mesajların metni."""
    s = {"sistem": 0, "isaret": 0, "metin": 0}
    sistemde, onceki, rol = True, "", ""
    for _, m in tokenlar:
        if sistemde:
            s["sistem"] += 1
            sistemde = m != "<|end|>"
        elif ozel_mi(m) or onceki in ("<|start|>", "<|channel|>"):
            s["isaret"] += 1
            if onceki == "<|start|>":
                rol = m
        elif rol == "developer" and m in ("#", " Instructions", "\\n\\n"):
            s["isaret"] += 1
        else:
            s["metin"] += 1
        onceki = m
    return s'''


def defter_yaz(veri: dict) -> None:
    import inspect

    sablon_kaynagi = inspect.getsource(sablon).replace("efor: str = \"low\", tarih: str = TARIH", "efor=\"low\", tarih=\"2026-12-15\"")
    sablon_kaynagi = sablon_kaynagi.replace("mesajlar: list", "mesajlar").replace(" -> str", "")
    konusmalar_tr = [k["tr"]["mesajlar"] for k in veri["konusmalar"]]
    tokenlar_tr = {"tr": [k["tr"]["tokenlar"] for k in veri["konusmalar"]], "en": [k["en"]["tokenlar"] for k in veri["konusmalar"]]}
    hucreler = [
        _md(
            "# Sohbet şablonu\n\nNeuron 101, 14. ünite. Bu defter sitedeki sahnenin kodudur.\n\nAPI'ye rol ve metin çiftlerinden "
            "oluşan bir mesaj listesi gider. Model ise tek bir token dizisi görür. Aradaki çeviriyi sohbet şablonu yapar. "
            "gpt-oss'un şablonu OpenAI'nin harmony biçimidir: her mesaj <|start|> ile başlar, rol adı, <|message|>, metin ve "
            "<|end|> gelir. Sağlayıcı başa kendi sistem mesajını koyar; API'de system rolüyle gönderilen metin developer "
            "mesajı olur. Bu defterdeki şablon, kayıtlı isteklerde Groq'un saydığı giriş tokenlarıyla aynı sayıyı verir."
        ),
        _md("## Konuşmalar\n\nÜç konuşma: sistem mesajı yok, sistem mesajı ve tek soru, iki tur süren bir konuşma."),
        _kod(f"KONUSMALAR = {_python(konusmalar_tr)}"),
        _md("## Sıfırdan: şablon\n\nSağlayıcının sistem mesajındaki tarih ve akıl yürütme düzeyi isteğe göre değişir; tarih satırının token sayısı değişmez."),
        _kod('SISTEM = (\n    ' + "\n    ".join(_python(x) for x in SISTEM.splitlines(keepends=True)) + "\n)\n\n\n" + sablon_kaynagi.strip() + "\n\n\nprint(sablon(KONUSMALAR[2]))"),
        _md("## Kütüphaneyle: tiktoken\n\ngpt-oss'un tokenlayıcısı açıktır; tiktoken'da o200k_harmony adıyla durur. Kurulum: pip install tiktoken."),
        _kod('import tiktoken\n\ne = tiktoken.get_encoding("o200k_harmony")\nt = e.encode(sablon(KONUSMALAR[2]), allowed_special="all")\nprint(len(t))\nprint([e.decode([x]) for x in t])', ("kutuphane",)),
        _md("## Kayıtlı tokenlar\n\nTokenlayıcı kurulu olmasa da defter çalışsın diye her konuşmanın tokenları, kimliği ve metniyle, Türkçe ve İngilizce."),
        _kod(f"TOKENLAR = {_python(tokenlar_tr)}"),
        _md("## Tokenların parçaları\n\nİlk <|end|> tokenına kadarki her şey sağlayıcının sistem mesajıdır. Sonra gelen özel tokenlar, rol ve kanal adları şablonun işaretleridir. Gerisi mesajların metnidir."),
        _kod(PARCALAR + "\n\n\nprint(parcalar(TOKENLAR[\"tr\"][2]))\nprint(parcalar(TOKENLAR[\"en\"][2]))"),
        _md("## Kendin dene\n\nKONUSMALAR'a kendi mesajlarını ekle ve tiktoken hücresinde token sayısına bak. Aynı soruyu Türkçe ve İngilizce yazıp karşılaştır: Türkçe kelimeler daha çok parçaya bölünür."),
        _md("## Beklenen sayılar\n\nSitenin testleri bu hücrenin çıktısını sitedeki hesapla karşılaştırır: her dilde toplam token, sistem, işaret ve metin."),
        _kod(
            '''import json

sonuc = []
for i in range(len(TOKENLAR["tr"])):
    s = []
    for d in ("tr", "en"):
        p = parcalar(TOKENLAR[d][i])
        s += [len(TOKENLAR[d][i]), p["sistem"], p["isaret"], p["metin"]]
    sonuc.append({"girdi": {"konusma": i}, "sonuc": s})
print(json.dumps(sonuc))''',
            ("beklenen",),
        ),
    ]
    for i, h in enumerate(hucreler):
        h["id"] = f"d{i:02d}"
    d = {
        "cells": hucreler,
        "metadata": {
            "colab": {"provenance": []},
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
            "language_info": {"name": "python"},
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }
    DEFTER.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{DEFTER.relative_to(KOK)}: {DEFTER.stat().st_size // 1024} KB")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    e = tiktoken.get_encoding("o200k_harmony")
    denetle(e)
    veri = {
        "_not": "scripts/sohbet_sablonu.py üretir; elle düzenlenmez. Karar kaydı 010, 1. konu.",
        "tarih": TARIH,
        "konusmalar": [
            {d: {"mesajlar": k, "sablon": sablon(k), "tokenlar": tokenlar(sablon(k), e)} for d, k in ((d, konusmalar(d)[i]) for d in ("tr", "en"))}
            for i in range(3)
        ],
    }
    CIKTI.write_text(json.dumps(veri, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"{CIKTI.relative_to(KOK)}: {CIKTI.stat().st_size // 1024} KB")
    defter_yaz(veri)


if __name__ == "__main__":
    main()
