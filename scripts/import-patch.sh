#!/usr/bin/env bash
set -euo pipefail

TARGET_NAME="${1:-}"
DOWNLOAD_DIR="/sdcard/Download"

if [ ! -r "$DOWNLOAD_DIR" ]; then
  echo "Sem acesso a $DOWNLOAD_DIR. Rode 'termux-setup-storage' e tente novamente."
  exit 1
fi

if [ -n "$TARGET_NAME" ] && [ -d "$DOWNLOAD_DIR/$TARGET_NAME" ]; then
  SRC_DIR="$DOWNLOAD_DIR/$TARGET_NAME"
else
  # Busca a pasta extraída mais recente relacionada ao app (cofre* ou protegido*)
  SRC_DIR=$(find "$DOWNLOAD_DIR" -maxdepth 1 -mindepth 1 -type d \( -iname "*cofre*" -o -iname "*protegido*" \) -printf "%T@ %p\n" 2>/dev/null | sort -nr | head -n 1 | cut -d' ' -f2-)
fi

if [ -z "$SRC_DIR" ] || [ ! -d "$SRC_DIR" ]; then
  echo "Nenhuma pasta encontrada em $DOWNLOAD_DIR. Pastas disponíveis:"
  ls -1 "$DOWNLOAD_DIR"
  exit 1
fi

rm -rf .tmp-import
mkdir -p .tmp-import
cp -r "$SRC_DIR"/. .tmp-import/

# Converte github-workflows/ (usado para driblar filtro de pastas ocultas do Android) para .github/workflows/
if [ -d ".tmp-import/github-workflows" ]; then
  mkdir -p .tmp-import/.github/workflows
  cp -r .tmp-import/github-workflows/. .tmp-import/.github/workflows/
  rm -rf .tmp-import/github-workflows
fi

echo "IMPORT_OK: Conteúdo de '$SRC_DIR' copiado para '.tmp-import/'."
find .tmp-import -maxdepth 4 -not -path '*/.*'
