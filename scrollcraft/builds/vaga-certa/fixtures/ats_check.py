"""Checagem estilo ATS: extrai o texto como parsers de currículo fazem e valida o essencial.
Uso: python ats_check.py '[{"path": "...pdf", "nome": "...", "titulo_parte": "...", "email": "...", "fone": "..."}]'
Requer: pip install pdfminer.six pypdf"""
import re, sys, json
from pdfminer.high_level import extract_text
from pypdf import PdfReader

SECOES = ["RESUMO PROFISSIONAL", "OBJETIVO", "EXPERIÊNCIA PROFISSIONAL", "FORMAÇÃO ACADÊMICA", "CURSOS",
          "HABILIDADES", "COMPETÊNCIAS", "IDIOMAS", "INFORMAÇÕES ADICIONAIS"]

def check(path, nome, titulo_parte, email, fone):
    txt = extract_text(path)
    lines = [l.strip() for l in txt.splitlines() if l.strip()]
    r = PdfReader(path)
    alt = "\n".join(p.extract_text() or "" for p in r.pages)
    meta = r.metadata or {}
    fonts, tounicode = set(), True
    for p in r.pages:
        for f in (p.get("/Resources", {}).get("/Font", {}) or {}).values():
            f = f.get_object(); fonts.add(str(f.get("/BaseFont")))
            if "/ToUnicode" not in f: tounicode = False
    found = [s for s in SECOES if s in lines]
    return {
        "nome na 1a linha": lines[0] == nome,
        "titulo/vaga presente": titulo_parte.lower() in txt.lower(),
        "email reconhecido": email in txt,
        "telefone reconhecido": fone in txt,
        "secoes detectadas": len(found) >= 5,
        "secoes na ordem": [SECOES.index(s) for s in found] == sorted(SECOES.index(s) for s in found),
        "sem letras espacadas": not re.search(r"\b(?:\w ){4,}\w\b", txt),
        "2o extrator (pypdf) igual": all(s in alt for s in found) and nome in alt,
        "metadados": bool(meta.get("/Title")) and bool(meta.get("/Author")) and bool(meta.get("/Keywords")),
        "fontes embutidas c/ ToUnicode": tounicode and all("+" in f for f in fonts),
    }, len(found), len(r.pages)

if __name__ == "__main__":
    falhas = 0
    for spec in json.loads(sys.argv[1]):
        res, n, pags = check(**spec)
        ruins = [k for k, v in res.items() if not v]
        falhas += len(ruins)
        print(f"{'OK   ' if not ruins else 'FALHA'} {spec['path'].rsplit('/', 1)[-1]}: {n} seções, {pags} pág." + (f" | falhou: {', '.join(ruins)}" if ruins else ""))
    sys.exit(1 if falhas else 0)
