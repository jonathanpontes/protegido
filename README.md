# Cofre de Senhas Offline (React Native + Expo)

Aplicativo Android 100% offline com banco SQLite local, criptografia AES-256 no Keystore e autenticação biométrica obrigatória para login, visualização, cópia, criação, edição e exclusão de senhas.

## Como gerar o `.apk` pronto para baixar (sem Android Studio)

1. Crie um repositório **privado** no GitHub (ex: `cofre-senhas`).
2. Extraia este ZIP e envie todos os arquivos (incluindo a pasta oculta `.github/workflows/build-apk.yml`) para a branch `main` usando Git:
   ```bash
   git init
   git add .
   git commit -m "Cofre de senhas offline"
   git branch -M main
   git remote add origin https://github.com/SEU_USUARIO/cofre-senhas.git
   git push -u origin main
   ```
3. Acesse a aba **Actions** no repositório do GitHub, aguarde ~4 minutos o workflow **Build Android APK** concluir e baixe o arquivo **`cofre-offline-apk`** na seção **Artifacts** (descompacte-o para obter o `app-release.apk`).
