"""Kod asistanları konusunda modelin yazdığı kodu denetleyip testlerini çalıştırır. Karar kaydı 011, bölüm 4.

Modelin kodu yalnızca kayıt sırasında, bu bilgisayarda çalışır; sitede ve CI'da çalışmaz. İki katman var:
1. Sözdizimi ağacı denetimi: import, çift alt çizgili adlar ve tehlikeli yerleşikler varsa kod hiç çalıştırılmaz.
2. Geçen kod geçici bir klasörde, python -I ile, ayrı bir süreçte, 10 saniye sınırıyla ve yalnızca zararsız
   yerleşiklerin bulunduğu bir ad alanında çalışır.
Bu tam bir korumalı alan değildir; görevler küçük ve kod bir kez çalıştığı için yeterli sayılır.
"""

import ast
import json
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

CALISTIRICI = """
import builtins, json, sys
izinli = {ad: getattr(builtins, ad) for ad in sys.argv[1].split(",")}
ortam = {"__builtins__": izinli}
sonuc = {"gecti": 0, "toplam": 0, "hatalar": []}
try:
    exec(compile(open("kod.py", encoding="utf-8").read() + "\\n" + open("testler.py", encoding="utf-8").read(),
                 "kod.py", "exec"), ortam)
except Exception as h:
    sonuc["yukleme"] = f"{type(h).__name__}: {h}"
for ad in [a for a in list(ortam) if a.startswith("test_") and callable(ortam[a])]:
    sonuc["toplam"] += 1
    try:
        ortam[ad]()
        sonuc["gecti"] += 1
    except AssertionError as h:
        sonuc["hatalar"].append({"test": ad, "hata": "AssertionError" + (f": {h}" if str(h) else "")})
    except Exception as h:
        sonuc["hatalar"].append({"test": ad, "hata": f"{type(h).__name__}: {h}"})
sys.stdout.write(json.dumps(sonuc))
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
        if isinstance(d, ast.Call) and isinstance(d.func, ast.Name) and d.func.id in YASAK_CAGRILAR:
            return f"yasak çağrı: {d.func.id}"
        if isinstance(d, ast.Name) and d.id in YASAK_CAGRILAR:
            return f"yasak ad: {d.id}"
    return None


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
        try:
            p = subprocess.run(
                [sys.executable, "-I", "calistir.py", ",".join(IZINLI)],
                check=False, cwd=k, capture_output=True, text=True, encoding="utf-8", timeout=SURE,
            )
        except subprocess.TimeoutExpired:
            return {"gecti": 0, "toplam": 0, "hatalar": [], "red": f"{SURE} saniyede bitmedi"}
    try:
        sonuc = json.loads(p.stdout)
    except ValueError:
        return {"gecti": 0, "toplam": 0, "hatalar": [], "red": "çalıştırıcı sonuç vermedi"}
    sonuc["hatalar"] = sonuc["hatalar"][:3]
    return sonuc
