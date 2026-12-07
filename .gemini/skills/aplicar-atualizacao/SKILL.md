---
name: aplicar-atualizacao
description: Importa a pasta extraída de /sdcard/Download para o projeto protegido, integra o código preservando o SQLite, instala dependências e roda todos os testes locais (npm run precheck). Use sempre que o usuário pedir para aplicar, importar ou integrar uma pasta baixada.
---

# Fluxo Automático de Importação e Validação Local (`protegido`)

Sempre que o usuário pedir para aplicar uma pasta baixada ou atualizar o app com o que foi extraído em Downloads:

1. **Importar arquivos de `/sdcard/Download`:**
   - Execute `bash scripts/import-patch.sh` (passe o nome da pasta como argumento se o usuário tiver especificado um nome).
   - Leia todos os arquivos copiados para `.tmp-import/`.

2. **Integrar ao projeto:**
   - Copie arquivos novos de configuração, workflows (`.github/workflows/`), scripts (`scripts/`), docs (`docs/`) e utilitários.
   - Integre alterações de telas, hooks e serviços preservando funcionalidades existentes e usando migrações seguras no SQLite (`ALTER TABLE` com verificação de coluna, sem apagar tabelas).
   - Se houver novos pacotes importados que não estão no `package.json`, instale-os com `npx expo install <pacotes>`.

3. **Validar localmente antes do push:**
   - Execute `npm run precheck` (que roda `npx tsc --noEmit`, `npx expo export --platform android --no-bytecode`, `npx expo prebuild --platform android --clean`, `node scripts/fix-kotlin.js`, valida ausência de Kotlin `1.9.24` e limpa `android/`).
   - Se `npm run precheck` acusar qualquer erro de TypeScript, importação ou configuração, corrija o código e rode `npm run precheck` novamente até sair com código `0`.

4. **Limpeza e resumo:**
   - Remova `.tmp-import/` (`rm -rf .tmp-import`).
   - Rode `git status -s` e informe ao usuário que tudo passou nos testes locais e está pronto para `git push`.
