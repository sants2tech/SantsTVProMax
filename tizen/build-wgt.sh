#!/usr/bin/env bash
# Empacota o projeto Tizen do SantsTV+ num ficheiro .wgt
# Uso:
#   ./build-wgt.sh                 # .wgt SEM assinatura (para o Apps2Samsung assinar)
#   TIZEN_PROFILE=Nome ./build-wgt.sh   # assina com o perfil do Tizen Studio, se o CLI existir
#
# O .wgt SEM assinatura NÃO instala direto na TV: tem de ser assinado
# antes — ou pelo Apps2Samsung (método do celular, ele assina sozinho),
# ou no Tizen Studio (método do computador, com o seu certificado Samsung).
# Ver INSTALACAO.md.
set -euo pipefail
cd "$(dirname "$0")"

VERSION="$(python3 -c "import xml.etree.ElementTree as ET; print(ET.parse('config.xml').getroot().get('version'))")"
OUT="SantsTVPlus-${VERSION}.wgt"

echo "== SantsTV+ Tizen — build do .wgt (versão ${VERSION}) =="

# 1) Validar o config.xml e os ficheiros obrigatórios.
python3 -c "import xml.etree.ElementTree as ET; ET.parse('config.xml'); print('config.xml: XML válido')"
for f in index.html icon.png; do
  test -f "$f" || { echo "ERRO: falta o ficheiro obrigatório: $f"; exit 1; }
done
echo "ficheiros obrigatórios: OK (index.html, icon.png)"

# 2) Empacotar.
rm -f "$OUT"
if command -v tizen >/dev/null 2>&1; then
  echo "Tizen CLI encontrado: a empacotar com 'tizen package'..."
  if [ -n "${TIZEN_PROFILE:-}" ]; then
    echo "Perfil de assinatura: ${TIZEN_PROFILE}"
    tizen package -t wgt -s "$TIZEN_PROFILE" -- .
  else
    echo "Sem perfil TIZEN_PROFILE: o .wgt sai SEM assinatura (o Apps2Samsung assina-o)."
    tizen package -t wgt -- .
  fi
  # O CLI escreve o .wgt com o nome do projeto; normalizar para SantsTVPlus-<versão>.wgt
  PRODUCED="$(ls -t *.wgt 2>/dev/null | head -n 1 || true)"
  if [ -z "${PRODUCED:-}" ]; then
    echo "ERRO: o Tizen CLI não produziu nenhum .wgt."
    exit 1
  fi
  if [ "$PRODUCED" != "$OUT" ]; then mv "$PRODUCED" "$OUT"; fi
else
  echo "Tizen CLI não encontrado: a empacotar como ZIP (formato .wgt, SEM assinatura)."
  echo "Para assinar, instale o pacote no Apps2Samsung (ele assina sozinho) ou no Tizen Studio."
  python3 - "$OUT" <<'PYEOF'
import sys, zipfile
out = sys.argv[1]
files = ["config.xml", "index.html", "icon.png", "icon-1920x1080.png", "logo.svg", "README.md"]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in files:
        z.write(f, arcname=f)
print("ficheiros no pacote:", ", ".join(files))
PYEOF
fi

# 3) Validar o pacote produzido.
python3 - "$OUT" <<'PYEOF'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
assert "config.xml" in names, "config.xml tem de estar no topo do .wgt"
assert "index.html" in names, "index.html tem de estar no topo do .wgt"
assert "icon.png" in names, "icon.png tem de estar no topo do .wgt"
print("pacote válido: config.xml, index.html e icon.png no topo do .wgt")
PYEOF
SIZE="$(stat -c%s "$OUT" 2>/dev/null || stat -f%z "$OUT")"
echo ""
echo "OK: $OUT (${SIZE} bytes)"
echo "Próximo passo: instale-o pela app Apps2Samsung no celular (ver INSTALACAO.md, Método B)"
echo "ou assine-o no Tizen Studio e instale-o pelo Device Manager (Método A)."
