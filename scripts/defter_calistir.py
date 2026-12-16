"""Bir konunun defterini Jupyter olmadan çalıştırır ve beklenen hücresinin çıktısını yazar.

Kütüphane hücreleri, örneğin PyTorch, atlanır: karşılaştırma yalnızca sıfırdan yazılmış koda dayanır,
böylece test makinesine büyük kütüphaneler kurulmaz. ag etiketli hücreler de atlanır: bunlar bir dil modeline
istek atar ve anahtar ister; testte defter kayıtlı cevaplarla çalışır. Karar kaydı 010, bölüm 5. Kullanım: python -I scripts/defter_calistir.py <defter.ipynb>
"""

import contextlib
import io
import json
import sys


def calistir(yol: str) -> str:
    with open(yol, encoding="utf-8") as dosya:
        defter = json.load(dosya)
    ortam: dict = {"__name__": "__defter__"}
    beklenen = None
    for hucre in defter["cells"]:
        if hucre["cell_type"] != "code":
            continue
        etiketler = hucre.get("metadata", {}).get("tags", [])
        if "kutuphane" in etiketler or "ag" in etiketler:
            continue
        tampon = io.StringIO()
        with contextlib.redirect_stdout(tampon):
            exec(compile("".join(hucre["source"]), yol, "exec"), ortam)
        if "beklenen" in etiketler:
            beklenen = tampon.getvalue()
    if beklenen is None:
        raise SystemExit(f"{yol}: beklenen etiketli hücre yok")
    return beklenen


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Kullanım: python -I scripts/defter_calistir.py <defter.ipynb>")
    sys.stdout.write(calistir(sys.argv[1]))
