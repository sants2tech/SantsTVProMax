"""Gera INSTALACAO.pdf a partir de INSTALACAO.md (conversor Markdown mínimo)."""
import re
import sys
from pathlib import Path

from fpdf import FPDF

SRC = Path(__file__).with_name("INSTALACAO.md")
OUT = Path(__file__).with_name("INSTALACAO.pdf")
FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")

def escape_html(s: str) -> str:
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def plain(s: str) -> str:
    """Texto sem formatação (para células de tabela, que não aceitam tags)."""
    s = re.sub(r"\*\*(.+?)\*\*", r"\1", s)
    s = re.sub(r"`([^`]+)`", r"\1", s)
    s = re.sub(r"\[(.+?)\]\(.+?\)", r"\1", s)
    s = re.sub(r"\*(.+?)\*", r"\1", s)
    s = "".join("" if 0x1F000 <= ord(c) <= 0x1FAFF else c for c in s)
    return escape_html(s)


def inline(s: str) -> str:
    s = escape_html(s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)  # **negrito**
    s = re.sub(r"`([^`]+)`", r"\1", s)  # `código` -> texto simples
    s = re.sub(r"\[(.+?)\]\(.+?\)", r"\1", s)  # [texto](url) -> texto
    s = re.sub(r"\*(.+?)\*", r"\1", s)  # *itálico* -> simples
    # A fonte DejaVu não tem emojis: tirar os que sobraram.
    s = "".join("" if 0x1F000 <= ord(c) <= 0x1FAFF else c for c in s)
    return s


md = SRC.read_text(encoding="utf-8")

# --- Markdown -> HTML simples (o que o write_html do fpdf2 entende) ---
html_parts: list[str] = []
lines = md.splitlines()
i = 0
in_code = False
while i < len(lines):
    line = lines[i]
    if line.strip().startswith("```"):
        in_code = not in_code
        i += 1
        continue
    if in_code:
        html_parts.append(f"<p>&nbsp;&nbsp;&nbsp;&nbsp;{escape_html(line)}</p>")
        i += 1
        continue
    if line.startswith("# "):
        html_parts.append(f"<h1>{inline(line[2:])}</h1>")
    elif line.startswith("## "):
        html_parts.append(f"<h2>{inline(line[3:])}</h2>")
    elif line.startswith("### "):
        html_parts.append(f"<h3>{inline(line[4:])}</h3>")
    elif line.strip() in ("---", "***", "___"):
        pass
    elif line.strip().startswith("|") and line.strip().endswith("|"):
        # Tabela: juntar as linhas da tabela e emitir <table>.
        rows = []
        while i < len(lines) and lines[i].strip().startswith("|"):
            rows.append(lines[i])
            i += 1
        i -= 1  # o loop externo avança 1
        body = [r for r in rows if not re.match(r"^\s*\|[\s\-:|]+\|\s*$", r)]
        if body:
            cells = [
                [c.strip() for c in r.strip().strip("|").split("|")] for r in body
            ]
            html_parts.append("<table border=\"1\">")
            for ri, row in enumerate(cells):
                tag = "th" if ri == 0 else "td"
                html_parts.append(
                    "<tr>" + "".join(f"<{tag}>{plain(c)}</{tag}>" for c in row) + "</tr>"
                )
            html_parts.append("</table>")
    elif line.startswith("> "):
        html_parts.append(f"<blockquote>{inline(line[2:])}</blockquote>")
    elif re.match(r"^\s*[-*]\s+", line):
        # Agrupar itens de lista.
        items = []
        while i < len(lines) and re.match(r"^\s*[-*]\s+", lines[i]):
            items.append(re.sub(r"^\s*[-*]\s+", "", lines[i]))
            i += 1
        i -= 1
        html_parts.append("<ul>" + "".join(f"<li>{inline(x)}</li>" for x in items) + "</ul>")
    elif re.match(r"^\s*\d+\.\s+", line):
        items = []
        while i < len(lines) and re.match(r"^\s*\d+\.\s+", lines[i]):
            items.append(re.sub(r"^\s*\d+\.\s+", "", lines[i]))
            i += 1
        i -= 1
        html_parts.append("<ol>" + "".join(f"<li>{inline(x)}</li>" for x in items) + "</ol>")
    elif line.strip():
        html_parts.append(f"<p>{inline(line)}</p>")
    i += 1




pdf = FPDF()
pdf.set_auto_page_break(auto=True, margin=15)
pdf.set_margins(15, 15, 15)
pdf.add_font("dejavu", "", str(FONT_DIR / "DejaVuSans.ttf"))
pdf.add_font("dejavu", "B", str(FONT_DIR / "DejaVuSans-Bold.ttf"))
pdf.add_font("mono", "", str(FONT_DIR / "DejaVuSansMono.ttf"))
pdf.add_font("mono", "B", str(FONT_DIR / "DejaVuSansMono-Bold.ttf"))
pdf.set_font("dejavu", "", 11)
pdf.add_page()
pdf.write_html("\n".join(html_parts), font_family="dejavu")
pdf.output(str(OUT))
print(f"{OUT.name}: {OUT.stat().st_size} bytes, {pdf.pages_count} páginas")
