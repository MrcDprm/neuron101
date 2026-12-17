"""Kod asistanları konusunda modelin yazdığı kodu denetleyip testlerini çalıştırır. Karar kaydı 011, bölüm 4.

Modelin kodu yalnızca kayıt sırasında, bu bilgisayarda çalışır; sitede ve CI'da çalışmaz. İki katman var:
1. Sözdizimi ağacı denetimi: import, çift alt çizgili adlar ve metinler, çerçeveye ve koda giden öznitelikler,
   örneğin gi_frame ya da f_globals, ve tehlikeli yerleşikler varsa kod hiç çalıştırılmaz. Çerçeveye ulaşan kod
   çalıştırıcının kendi ad alanına, oradan bütün yerleşiklere geçebilirdi.
2. Geçen kod geçici bir klasörde, python -I ile, ortam değişkenleri boşaltılmış ayrı bir süreçte, 10 saniye
   sınırıyla ve yalnızca zararsız yerleşiklerin bulunduğu bir ad alanında çalışır. API anahtarı alt sürece geçmez.
Bu tam bir korumalı alan değildir; görevler küçük ve kod bir kez çalıştığı için yeterli sayılır.

Sonuç ayrı bir dosyaya yazılır, böylece modelin kodundaki print sonucu bozmaz. Yalnızca test dosyasındaki testler
sayılır: modelin kendi yazdığı test_ fonksiyonları ve yerleşiklerin adını taşıyan tanımları testlerden önce silinir.
"""

import ast
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

SURE = 10
YASAK_CAGRILAR = {
    "exec", "eval", "open", "compile", "input", "getattr", "setattr", "delattr", "globals", "locals", "vars",
    "breakpoint", "help", "memoryview", "type", "super", "dir", "exit", "quit",
}
# Çalıştırıcının ad alanındaki yerleşikler; dosyaya, ağa ve modüllere giden hiçbir şey yok.
IZINLI = [
    "abs", "all", "any", "bool", "dict", "divmod", "enumerate", "filter", "float", "int", "isinstance", "len",
    "list", "map", "max", "min", "pow", "range", "reversed", "round", "set", "sorted", "str", "sum", "tuple",
    "zip", "print", "Exception", "ValueError", "TypeError", "KeyError", "IndexError", "ZeroDivisionError",
    "AssertionError",
]
# Bu öneklerle başlayan öznitelikler üreteçlerin, eş yordamların, çerçevelerin, hata izlerinin ve kod nesnelerinin
# içine açılır.
YASAK_ONEKLER = ("gi_", "cr_", "ag_", "f_", "tb_", "co_")

CALISTIRICI = """
import builtins, json, sys
izinli = {ad: getattr(builtins, ad) for ad in sys.argv[1].split(",")}
testler = [a for a in sys.argv[2].split(",") if a]
ortam = {"__builtins__": izinli}
sonuc = {"gecti": 0, "toplam": 0, "hatalar": []}
try:
    exec(compile(open("kod.py", encoding="utf-8").read(), "kod.py", "exec"), ortam)
except Exception as h:
    sonuc["yukleme"] = f"{type(h).__name__}: {h}"
for ad in [a for a in ortam if a.startswith("test_") or a in izinli]:
    del ortam[ad]
try:
    exec(compile(open("testler.py", encoding="utf-8").read(), "testler.py", "exec"), ortam)
except Exception as h:
    sonuc["yukleme"] = f"{type(h).__name__}: {h}"
for ad in [a for a in testler if callable(ortam.get(a))]:
    sonuc["toplam"] += 1
    try:
        ortam[ad]()
        sonuc["gecti"] += 1
    except AssertionError as h:
        sonuc["hatalar"].append({"test": ad, "hata": "AssertionError" + (f": {h}" if str(h) else "")})
    except Exception as h:
        sonuc["hatalar"].append({"test": ad, "hata": f"{type(h).__name__}: {h}"})
with open("sonuc.json", "w", encoding="utf-8") as f:
    f.write(json.dumps(sonuc))
"""


def denetle(kaynak: str) -> str | None:
    """Kod çalıştırılmadan reddedilecekse nedeni, yoksa None."""
    try:
        agac = ast.parse(kaynak)
    except SyntaxError as h:
        return f"sözdizimi hatası, satır {h.lineno}"
    for d in ast.walk(agac):
        if isinstance(d, (ast.Import, ast.ImportFrom)):
            return "import"
        if isinstance(d, (ast.Global, ast.Nonlocal)):
            return "global"
        if isinstance(d, ast.Name) and d.id.startswith("__"):
            return "çift alt çizgili ad"
        if isinstance(d, ast.Attribute) and d.attr.startswith("__"):
            return "çift alt çizgili ad"
        if isinstance(d, ast.Attribute) and d.attr.startswith(YASAK_ONEKLER):
            return f"yasak öznitelik: {d.attr}"
        if isinstance(d, ast.Constant) and isinstance(d.value, str) and "__" in d.value:
            return "çift alt çizgili metin"
        if isinstance(d, ast.Call) and isinstance(d.func, ast.Name) and d.func.id in YASAK_CAGRILAR:
            return f"yasak çağrı: {d.func.id}"
        if isinstance(d, ast.Name) and d.id in YASAK_CAGRILAR:
            return f"yasak ad: {d.id}"
    return None


def test_adlari(testler: str) -> list[str]:
    """Test dosyasının üst düzeyindeki test_ fonksiyonları, yazıldıkları sırayla."""
    try:
        govde = ast.parse(testler).body
    except SyntaxError:
        return []
    return [d.name for d in govde if isinstance(d, ast.FunctionDef) and d.name.startswith("test_")]


def calistir(kod: str, testler: str) -> dict:
    """Testlerin sonucu: geçen ve toplam test sayısı, ilk hatalar. Denetimden geçmeyen kod için red nedeni."""
    neden = denetle(kod)
    if neden:
        return {"gecti": 0, "toplam": 0, "hatalar": [], "red": neden}
    with tempfile.TemporaryDirectory(prefix="neuron101-kod-") as klasor:
        k = Path(klasor)
        (k / "kod.py").write_text(kod, encoding="utf-8")
        (k / "testler.py").write_text(testler, encoding="utf-8")
        (k / "calistir.py").write_text(CALISTIRICI, encoding="utf-8")
        # Windows'ta Python SYSTEMROOT olmadan başlayamaz; başka hiçbir ortam değişkeni alt sürece geçmez.
        ortam = {"SYSTEMROOT": os.environ["SYSTEMROOT"]} if "SYSTEMROOT" in os.environ else {}
        try:
            subprocess.run(
                [sys.executable, "-I", "calistir.py", ",".join(IZINLI), ",".join(test_adlari(testler))],
                check=False, cwd=k, env=ortam, capture_output=True, timeout=SURE,
            )
        except subprocess.TimeoutExpired:
            return {"gecti": 0, "toplam": 0, "hatalar": [], "red": f"{SURE} saniyede bitmedi"}
        try:
            sonuc = json.loads((k / "sonuc.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {"gecti": 0, "toplam": 0, "hatalar": [], "red": "çalıştırıcı sonuç vermedi"}
    sonuc["hatalar"] = sonuc["hatalar"][:3]
    return sonuc
