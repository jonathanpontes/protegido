# Cofre de Senhas Offline (React Native + Expo)

Aplicativo Android 100% offline com banco SQLite local, criptografia AES-256-CBC + HMAC-SHA256 no Keystore, bloqueio de internet e autenticação biométrica obrigatória.

## Como compilar o `.apk` pelo GitHub Actions

1. Extraia o conteúdo deste ZIP diretamente na pasta raiz do repositório.
2. Envie os arquivos (incluindo `.github/workflows/build-apk.yml`) para a branch `main`.
3. Acesse a aba **Actions**, aguarde o workflow **Build Android APK** concluir com sucesso e baixe o artefato **`cofre-offline-apk`** na seção **Artifacts**.
