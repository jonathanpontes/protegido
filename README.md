# Cofre Offline (`protegido`)

Gerenciador de senhas, códigos 2FA (TOTP) e dados confidenciais para Android construído com **arquitetura 100% offline**, zero permissões de rede e criptografia local forte.

* **Página Oficial & Política de Privacidade (GitHub Pages):** [https://jonathanpontes.github.io/protegido/](https://jonathanpontes.github.io/protegido/)
* **Pacote Android:** `com.jonathanpontes.cofreoffline`
* **Autor:** Jonathan Roberto

---

## 1. Arquitetura e Garantias de Segurança

* **Zero Acesso à Internet:** As permissões `android.permission.INTERNET` e `android.permission.ACCESS_NETWORK_STATE` são bloqueadas no `AndroidManifest.xml` via `blockedPermissions` no `app.json`, e `allowBackup` está desativado (`false`).
* **Criptografia Local (Encrypt-then-MAC):** Banco de dados **SQLite** local (`expo-sqlite`) protegido com **AES-256-CBC + HMAC-SHA256** (`src/security/cryptoEngine.ts`) e chave mestra de 512 bits vinculada ao **Android Keystore** (`expo-secure-store`).
* **Autenticação Biométrica e Proteção de Tela:** Desbloqueio obrigatório via biometria (`expo-local-authentication`), bloqueio de capturas de tela e prévias no carrossel (`expo-screen-capture`), travamento automático ao minimizar (`AppState`) e limpeza automática da área de transferência após 25 segundos.
* **Autenticador 2FA Offline (TOTP):** Geração local de códigos temporários de 6 dígitos em tempo real com contador de 30 segundos (`src/utils/totp.ts`).
* **Gerador de Senhas e Auditoria de Segurança:** Criação de senhas criptograficamente seguras (`expo-crypto`) e diagnóstico local de senhas fracas, reutilizadas ou desatualizadas há mais de 180 dias (`src/utils/passwordGenerator.ts`).
* **Backup Portátil `.cofre` v2:** Exportação direta para pastas do dispositivo via **Android Storage Access Framework (SAF)** ou compartilhamento, com criptografia **PBKDF2-HMAC-SHA256 (100.000 iterações) + AES-256-CBC + HMAC-SHA256**, preservando tanto os registros quanto os segredos 2FA TOTP (`src/utils/backupService.ts`).

---

## 2. Estrutura do Projeto

```text
protegido/
├── .github/workflows/
│   ├── build-android.yml        # Gera APK de testes e AAB assinado para Google Play
│   └── ci-tests.yml             # Valida TypeScript, testes Jest, Metro e Kotlin 1.9.25
├── __mocks__/
│   └── expo-crypto.ts           # Mock Node.js para testes unitários Jest
├── docs/
│   ├── index.html               # Landing page + Política de Privacidade bilíngue (GitHub Pages)
│   └── .nojekyll                # Desativa processamento Jekyll no GitHub Pages
├── playstore/
│   └── STORE_LISTING_PT_EN.md   # Textos ASO (PT/EN) da Google Play Store
├── scripts/
│   ├── fix-kotlin.js            # Força Kotlin 1.9.25 após expo prebuild (Compose 1.5.15)
│   ├── generate-keystore.sh     # Gera upload-keystore.jks e configura secrets no GitHub
│   ├── import-patch.sh          # Script auxiliar de importação de patches no Termux
│   └── setup-playstore.js       # Configura targetSdkVersion 36 e bloqueio de INTERNET
├── src/
│   ├── database/db.ts
│   ├── hooks/useVaultSecurity.ts
│   ├── i18n/translations.ts
│   ├── security/
│   │   ├── __tests__/           # Testes de criptografia e assinatura de autoria
│   │   ├── authorSignature.ts
│   │   ├── biometrics.ts
│   │   ├── crypto.ts
│   │   └── cryptoEngine.ts
│   ├── types/vault.ts
│   └── utils/
│       ├── __tests__/           # Testes de TOTP, gerador/auditoria e backup .cofre
│       ├── backupService.ts     # Exportação SAF/Share e importação resiliente .cofre v2
│       ├── passwordGenerator.ts
│       ├── portableBackup.ts
│       └── totp.ts
└── App.tsx
```

---

## 3. Testes Automatizados e Validação Local

### Comandos Disponíveis

```bash
# Executar todas as suítes de teste (Jest)
npm test

# Executar apenas testes de regras de negócio (TOTP, senhas, auditoria, backup .cofre)
npm run test:business

# Executar apenas testes de segurança e criptografia
npm run test:security

# Validação completa antes do push:
# (npm ci --dry-run + Jest + tsc --noEmit + Metro bundle + expo prebuild + Kotlin 1.9.25)
npm run precheck
```

### Esteiras no GitHub Actions

As esteiras disparam automaticamente em pushes para `main`, `develop`, `feature/**` e `bug-fix/**` (e em Pull Requests para `main`/`develop`):

1. **`CI - Validação de Código e Regras de Negócio` (`.github/workflows/ci-tests.yml`):**
   * Instala dependências via `npm ci` (exigindo sincronia exata entre `package.json` e `package-lock.json`).
   * Valida tipagem estática (`npx tsc --noEmit`).
   * Executa toda a suíte Jest (`npm test -- --ci`).
   * Valida o bundle Metro Android e audita o `expo prebuild` com `scripts/fix-kotlin.js`.
2. **`Build Android (AAB Play Store & APK Teste)` (`.github/workflows/build-android.yml`):**
   * Compila e publica o artefato **`cofre-offline-teste-apk`** (`.apk` para testes no aparelho).
   * Compila e publica o artefato **`cofre-offline-playstore-aab`** (`.aab` assinado com a Keystore oficial para a Google Play Store).

---

## 4. Ativação do GitHub Pages e Google Play Store

1. **Publicar na branch `main`:** O GitHub Pages está configurado para servir os arquivos estáticos da pasta `/docs` na branch `main`.
2. **Ativar via terminal (`gh api`):**
   ```bash
   gh api --method POST /repos/jonathanpontes/protegido/pages      --input - <<< '{"build_type":"legacy","source":{"branch":"main","path":"/docs"}}'
   ```
   *(Se o Pages já tiver sido criado anteriormente, troque `POST` por `PUT`.)*
3. **Google Play Console:** Informe `https://jonathanpontes.github.io/protegido/` no campo *Política de Privacidade* e utilize os textos de descrição disponíveis em `playstore/STORE_LISTING_PT_EN.md`.

## Licença

Veja o arquivo [LICENSE](LICENSE).
