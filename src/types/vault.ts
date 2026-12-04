export type CategoryType =
  | 'email'
  | 'banco'
  | 'dados_pessoais'
  | 'cartoes'
  | 'notas';

export interface CategoryFieldConfig {
  key: string;
  label: string;
  placeholder: string;
  sensitive?: boolean;
  multiline?: boolean;
}

export interface VaultPayload {
  category: CategoryType;
  title: string;
  fields: Record<string, string>;
  updatedAt: number;
}

export interface VaultRecord {
  id: string;
  encryptedData: string;
  updatedAt: number;
}

export const CATEGORY_CONFIG: Record<
  CategoryType,
  { label: string; fields: CategoryFieldConfig[] }
> = {
  email: {
    label: 'E-mail',
    fields: [
      { key: 'usuario', label: 'E-mail / Usuário', placeholder: 'nome@dominio.com' },
      { key: 'senha', label: 'Senha', placeholder: '••••••••', sensitive: true },
      { key: 'recuperacao', label: 'E-mail de Recuperação', placeholder: 'opcional' },
      { key: 'obs', label: 'Observações', placeholder: '2FA, dicas...', multiline: true },
    ],
  },
  banco: {
    label: 'Banco',
    fields: [
      { key: 'instituicao', label: 'Instituição', placeholder: 'Ex: Itaú, Nubank' },
      { key: 'agenciaConta', label: 'Agência e Conta', placeholder: '0000 / 00000-0' },
      { key: 'senhaApp', label: 'Senha do App', placeholder: '••••••••', sensitive: true },
      { key: 'senhaCartao', label: 'Senha do Cartão', placeholder: '••••', sensitive: true },
      { key: 'pix', label: 'Chave PIX', placeholder: 'CPF, e-mail ou aleatória' },
    ],
  },
  dados_pessoais: {
    label: 'Dados Pessoais',
    fields: [
      { key: 'tipoDoc', label: 'Tipo de Documento', placeholder: 'CPF, RG, CNH, Passaporte' },
      { key: 'numero', label: 'Número', placeholder: '000.000.000-00', sensitive: true },
      { key: 'orgaoEmissor', label: 'Órgão Emissor / UF', placeholder: 'SSP/SP, DETRAN' },
      { key: 'validade', label: 'Data de Validade', placeholder: 'DD/MM/AAAA' },
      { key: 'obs', label: 'Observações', placeholder: 'Registro, categoria CNH...', multiline: true },
    ],
  },
  cartoes: {
    label: 'Cartões',
    fields: [
      { key: 'numero', label: 'Número do Cartão', placeholder: '0000 0000 0000 0000', sensitive: true },
      { key: 'validade', label: 'Validade', placeholder: 'MM/AA' },
      { key: 'cvv', label: 'CVV', placeholder: '•••', sensitive: true },
      { key: 'senha', label: 'Senha', placeholder: '••••', sensitive: true },
    ],
  },
  notas: {
    label: 'Notas Seguras',
    fields: [
      {
        key: 'conteudo',
        label: 'Conteúdo Confidencial',
        placeholder: 'Códigos de recuperação 2FA, seed phrases...',
        sensitive: true,
        multiline: true,
      },
    ],
  },
};
