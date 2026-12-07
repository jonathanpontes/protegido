#!/usr/bin/env bash
set -euo pipefail

KEYSTORE_FILE="upload-keystore.jks"
B64_FILE="keystore.b64"
ALIAS="upload"

echo "=== Gerador de Keystore Oficial para Google Play Store ==="
if [ -f "$KEYSTORE_FILE" ]; then
  echo "Aviso: $KEYSTORE_FILE já existe neste diretório. Remova ou mova antes de gerar outro."
  exit 1
fi

read -rsp "Digite uma senha forte para a Keystore (mínimo 8 caracteres): " STORE_PASS
echo ""
read -rsp "Confirme a senha da Keystore: " STORE_PASS_CONFIRM
echo ""

if [ "$STORE_PASS" != "$STORE_PASS_CONFIRM" ]; then
  echo "Erro: As senhas não coincidem."
  exit 1
fi

keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore "$KEYSTORE_FILE" \
  -alias "$ALIAS" \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -storepass "$STORE_PASS" \
  -keypass "$STORE_PASS" \
  -dname "CN=Jonathan Roberto, OU=Mobile, O=Cofre Offline, L=Cotia, ST=Sao Paulo, C=BR"

if base64 --help 2>&1 | grep -q -- "-w"; then
  base64 -w 0 "$KEYSTORE_FILE" > "$B64_FILE"
else
  base64 "$KEYSTORE_FILE" | tr -d '\n' > "$B64_FILE"
fi

touch .gitignore
grep -qxF "*.jks" .gitignore || echo "*.jks" >> .gitignore
grep -qxF "*.b64" .gitignore || echo "*.b64" >> .gitignore

echo ""
echo "Keystore gerada: $KEYSTORE_FILE"
echo "IMPORTANTE: Faça backup seguro de $KEYSTORE_FILE e da senha fora do celular!"
echo ""

if command -v gh >/dev/null 2>&1; then
  read -rp "Deseja enviar os 4 secrets automaticamente para o GitHub via 'gh secret set'? (s/N): " UPLOAD_GH
  if [[ "$UPLOAD_GH" =~ ^[Ss]$ ]]; then
    gh secret set ANDROID_KEYSTORE_BASE64 < "$B64_FILE"
    printf "%s" "$STORE_PASS" | gh secret set ANDROID_KEYSTORE_PASSWORD
    printf "%s" "$ALIAS" | gh secret set ANDROID_KEY_ALIAS
    printf "%s" "$STORE_PASS" | gh secret set ANDROID_KEY_PASSWORD
    echo "Secrets configurados com sucesso no GitHub Actions!"
  fi
else
  echo "Adicione manualmente em Settings > Secrets and variables > Actions:"
  echo "  - ANDROID_KEYSTORE_BASE64 (conteúdo de $B64_FILE)"
  echo "  - ANDROID_KEYSTORE_PASSWORD"
  echo "  - ANDROID_KEY_ALIAS = $ALIAS"
  echo "  - ANDROID_KEY_PASSWORD"
fi
