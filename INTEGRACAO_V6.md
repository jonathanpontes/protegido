# Instruções de Integração (Backup SAF + GitHub Pages + README + Política Offline)

1. Copie todos os arquivos desta pasta mantendo a estrutura de diretórios para a raiz de `~/protegido`:
   - `app.json`
   - `src/utils/backupService.ts`
   - `src/utils/portableBackup.ts`
   - `src/utils/__tests__/backupService.test.ts`
   - `App.tsx`
   - `docs/index.html`
   - `docs/.nojekyll`
   - `README.md`
2. Não é necessário instalar pacotes externos (todas as dependências já constam no `package.json` e `package-lock.json`).
3. Execute `npm run precheck` para validar `npm ci --dry-run`, todos os testes Jest (incluindo `backupService.test.ts`), `tsc --noEmit`, Metro bundle e `expo prebuild` com Kotlin 1.9.25.
