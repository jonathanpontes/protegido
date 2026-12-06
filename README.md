# Cofre Offline (`com.jonathanpontes.cofreoffline`)

Aplicativo Android 100% offline para gerenciamento de senhas e documentos pessoais, desenvolvido em **React Native + Expo SDK 52 (TypeScript)**.

**Autor:** Jonathan Roberto (`github.com/jonathanpontes/protegido`)

## Recursos e Segurança Implementados
- **100% Offline:** Permissão `android.permission.INTERNET` bloqueada no manifesto e `allowBackup: false`.
- **Criptografia em TypeScript Puro:** AES-256-CBC + HMAC-SHA256 (Encrypt-then-MAC com IV aleatório único a cada gravação) e chave mestra armazenada no Android Keystore (`expo-secure-store`).
- **Biometria Seletiva:** Exigida na abertura do app, ao voltar de segundo plano/troca de aba e ao revelar dados sensíveis — **sem solicitar digital novamente ao salvar** durante uma sessão já autenticada.
- **Blindagem Local:** Bloqueio de captura de tela e prévia no multitarefa (`FLAG_SECURE` via `expo-screen-capture`) e limpeza automática da área de transferência após 25 segundos.
- **Categorias Dinâmicas:** E-mail, Banco, Dados Pessoais (CPF, RG, CNH, Passaporte), Cartões e Notas Seguras.
- **Backup Criptografado (`.cofre`):** Exportação e importação protegidas por derivação de chave PBKDF2-HMAC-SHA256 (100.000 iterações).
- **Proteção de Código & Autoria:** Ofuscação via `obfuscator-io-metro-plugin` + R8/ProGuard (`expo-build-properties`), arquivo `LICENSE` e assinatura SHA-256 de autoria embutida no bundle Hermes.

## Como Fazer o Commit e Gerar o APK no GitHub Actions
1. Extraia o conteúdo deste ZIP diretamente na raiz do repositório `jonathanpontes/protegido` (garantindo que `package.json`, `app.json` e `.github/workflows/build-apk.yml` fiquem na raiz).
2. Execute:
   ```bash
   git add .
   git commit -m "feat: cofre offline v1.2.0 com categorias, blindagem local, backup PBKDF2 e protecao de autoria"
   git push origin main
   ```
3. Acesse a aba **Actions** no GitHub para baixar o artefato `cofre-offline-apk`.
