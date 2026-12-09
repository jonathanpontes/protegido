import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import * as Clipboard from 'expo-clipboard';
import {
  bytesToHex,
  decryptString,
  encryptString,
} from './src/security/cryptoEngine';
import { AUTHOR_METADATA, getBuildWatermark } from './src/security/authorSignature';
import { CATEGORY_CONFIG, CategoryType, VaultPayload } from './src/types/vault';
import { generateTotp } from './src/utils/totp';
import { generateStrongPassword, auditVault, VaultAuditResult } from './src/utils/passwordGenerator';
import { createPortableBackup, restorePortableBackup } from './src/utils/portableBackup';
import { useVaultSecurity } from './src/hooks/useVaultSecurity';
import { translations } from './src/i18n/translations';

const KEYSTORE_ALIAS = 'cofre_offline_master_key_v1';
const DAYS_180_MS = 180 * 24 * 60 * 60 * 1000;
const t = translations.pt;

interface DecryptedRow {
  id: string;
  payload: VaultPayload;
  totpSecret?: string;
}

export default function App() {
  const [isLocked, setIsLocked] = useState(true);
  const [records, setRecords] = useState<DecryptedRow[]>([]);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<CategoryType | 'todos'>('todos');

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryType>('email');
  const [title, setTitle] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [totpSecret, setTotpSecret] = useState('');

  const [backupModal, setBackupModal] = useState<'export' | 'import' | null>(null);
  const [backupPassword, setBackupPassword] = useState('');
  const [isBackupBusy, setIsBackupBusy] = useState(false);
  const [auditModalVisible, setAuditModalVisible] = useState(false);
  const [auditResult, setAuditResult] = useState<VaultAuditResult | null>(null);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);

  const [totpCodes, setTotpCodes] = useState<Record<string, { code: string; remaining: number }>>({});

  const masterKeyRef = useRef<string | null>(null);
  const dbRef = useRef<SQLite.SQLiteDatabase | null>(null);
  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lockVault = () => {
    masterKeyRef.current = null;
    setRevealedIds({});
    setRecords([]);
    setEditorVisible(false);
    setBackupModal(null);
    setBackupPassword('');
    setIsBackupBusy(false);
    setAuditModalVisible(false);
    setIsLocked(true);
  };

  useVaultSecurity(lockVault);

  const getDb = async () => {
    if (!dbRef.current) {
      const db = await SQLite.openDatabaseAsync('cofre_offline.db');
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS vault_items (
          id TEXT PRIMARY KEY NOT NULL,
          encrypted_data TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          totp_secret TEXT
        );
      `);
      try {
        await db.execAsync(`ALTER TABLE vault_items ADD COLUMN totp_secret TEXT;`);
      } catch {}
      try {
        await db.execAsync(`ALTER TABLE vault_items ADD COLUMN updated_at INTEGER;`);
      } catch {}
      dbRef.current = db;
    }
    return dbRef.current;
  };

  const handleUnlock = async () => {
    const auth = await LocalAuthentication.authenticateAsync({
      promptMessage: t.unlockBiometric,
      cancelLabel: t.cancel,
      disableDeviceFallback: false,
    });

    if (!auth.success) return;

    let keyHex = await SecureStore.getItemAsync(KEYSTORE_ALIAS);
    if (!keyHex) {
      keyHex = bytesToHex(Crypto.getRandomBytes(64));
      await SecureStore.setItemAsync(KEYSTORE_ALIAS, keyHex, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    }

    masterKeyRef.current = keyHex;
    await loadAllRecords(keyHex);
    setIsLocked(false);
  };

  const loadAllRecords = async (keyHex: string) => {
    const db = await getDb();
    const rows = await db.getAllAsync<{ id: string; encrypted_data: string; totp_secret?: string }>(
      'SELECT id, encrypted_data, totp_secret FROM vault_items ORDER BY updated_at DESC'
    );
    const decrypted: DecryptedRow[] = rows.map((r) => ({
      id: r.id,
      payload: JSON.parse(decryptString(r.encrypted_data, keyHex)) as VaultPayload,
      totpSecret: r.totp_secret ? decryptString(r.totp_secret, keyHex) : undefined,
    }));
    setRecords(decrypted);
  };

  // Live TOTP updater interval
  useEffect(() => {
    if (isLocked) return;
    const interval = setInterval(async () => {
      const nowSec = Date.now() / 1000;
      const newCodes: Record<string, { code: string; remaining: number }> = {};
      for (const rec of records) {
        if (rec.totpSecret) {
          const res = await generateTotp(rec.totpSecret, nowSec);
          newCodes[rec.id] = { code: res.code, remaining: res.remainingSeconds };
        }
      }
      setTotpCodes(newCodes);
    }, 1000);
    return () => clearInterval(interval);
  }, [records, isLocked]);

  const handleSave = async () => {
    if (!masterKeyRef.current) {
      lockVault();
      return;
    }
    if (!title.trim()) {
      Alert.alert('Atenção', 'Informe um título para identificar o registro.');
      return;
    }

    const now = Date.now();
    const payload: VaultPayload = {
      category,
      title: title.trim(),
      fields,
      updatedAt: now,
    };

    const encrypted = encryptString(JSON.stringify(payload), masterKeyRef.current);
    const encryptedTotp = totpSecret.trim() ? encryptString(totpSecret.trim(), masterKeyRef.current) : null;
    const db = await getDb();
    const id = editingId ?? bytesToHex(Crypto.getRandomBytes(8));

    await db.runAsync(
      'INSERT OR REPLACE INTO vault_items (id, encrypted_data, updated_at, totp_secret) VALUES (?, ?, ?, ?)',
      [id, encrypted, now, encryptedTotp]
    );

    await loadAllRecords(masterKeyRef.current);
    setEditorVisible(false);
    setEditingId(null);
    setTitle('');
    setFields({});
    setTotpSecret('');
  };

  const handleRevealItem = async (id: string) => {
    if (revealedIds[id]) {
      setRevealedIds((prev) => ({ ...prev, [id]: false }));
      return;
    }
    const auth = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Confirme sua digital para visualizar os dados',
      cancelLabel: t.cancel,
    });
    if (auth.success) {
      setRevealedIds((prev) => ({ ...prev, [id]: true }));
    }
  };

  const handleCopySecret = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value);
    if (clipboardTimerRef.current) {
      clearTimeout(clipboardTimerRef.current);
    }
    Alert.alert(t.copied, `${label} copiado. Será apagado da área de transferência em 25s.`);
    clipboardTimerRef.current = setTimeout(() => {
      Clipboard.setStringAsync('');
    }, 25_000);
  };

  const openNewEditor = () => {
    setEditingId(null);
    setCategory('email');
    setTitle('');
    setFields({});
    setTotpSecret('');
    setEditorVisible(true);
  };

  const openEditEditor = (item: DecryptedRow) => {
    setEditingId(item.id);
    setCategory(item.payload.category);
    setTitle(item.payload.title);
    setFields({ ...item.payload.fields });
    setTotpSecret(item.totpSecret || '');
    setEditorVisible(true);
  };

  const handleDelete = (id: string) => {
    Alert.alert('Excluir registro', 'Tem certeza que deseja apagar permanentemente?', [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.delete,
        style: 'destructive',
        onPress: async () => {
          if (!masterKeyRef.current) return;
          const db = await getDb();
          await db.runAsync('DELETE FROM vault_items WHERE id = ?', [id]);
          await loadAllRecords(masterKeyRef.current);
        },
      },
    ]);
  };

  const handleBackupAction = async (exportMode: 'save' | 'share' = 'save') => {
    if (isBackupBusy) return;
    if (backupPassword.length < 6) {
      Alert.alert('Senha curta', 'Use pelo menos 6 caracteres para proteger o backup.');
      return;
    }
    if (backupModal === 'export' && records.length === 0) {
      Alert.alert('Cofre vazio', 'Cadastre pelo menos um registro antes de exportar um backup.');
      return;
    }

    setIsBackupBusy(true);
    await new Promise((resolve) => setTimeout(resolve, 60));

    try {
      if (backupModal === 'export') {
        const result = await createPortableBackup(
          records.map((r) => ({ payload: r.payload, totpSecret: r.totpSecret })),
          backupPassword,
          exportMode
        );
        if (result.status === 'cancelled') {
          setIsBackupBusy(false);
          return;
        }
        setBackupModal(null);
        setBackupPassword('');
        Alert.alert(
          'Backup Exportado',
          result.status === 'saved'
            ? `Arquivo "${result.fileName}" salvo com sucesso na pasta escolhida!`
            : `Arquivo "${result.fileName}" pronto para envio/salvamento!`
        );
      } else if (backupModal === 'import' && masterKeyRef.current) {
        const imported = await restorePortableBackup(backupPassword);
        if (!imported) {
          setIsBackupBusy(false);
          return;
        }
        const db = await getDb();
        for (const entry of imported) {
          const id = bytesToHex(Crypto.getRandomBytes(8));
          const enc = encryptString(JSON.stringify(entry.payload), masterKeyRef.current);
          const encTotp = entry.totpSecret
            ? encryptString(entry.totpSecret, masterKeyRef.current)
            : null;
          await db.runAsync(
            'INSERT INTO vault_items (id, encrypted_data, updated_at, totp_secret) VALUES (?, ?, ?, ?)',
            [id, enc, entry.payload.updatedAt || Date.now(), encTotp]
          );
        }
        await loadAllRecords(masterKeyRef.current);
        setBackupModal(null);
        setBackupPassword('');
        Alert.alert('Sucesso', `${imported.length} registro(s) importado(s) com sucesso!`);
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível processar o arquivo .cofre.';
      Alert.alert('Falha no Backup', msg);
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleRunAudit = () => {
    const res = auditVault(
      records.map((r) => ({
        id: r.id,
        title: r.payload.title,
        fields: r.payload.fields,
        updatedAt: r.payload.updatedAt,
      }))
    );
    setAuditResult(res);
    setAuditModalVisible(true);
  };

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      const matchesCat = selectedFilter === 'todos' || r.payload.category === selectedFilter;
      const matchesSearch = r.payload.title.toLowerCase().includes(search.toLowerCase());
      return matchesCat && matchesSearch;
    });
  }, [records, selectedFilter, search]);

  if (isLocked) {
    return (
      <SafeAreaView style={styles.lockContainer}>
        <StatusBar style="light" />
        <Text style={styles.lockTitle}>{t.title}</Text>
        <Text style={styles.lockSub}>{t.subtitle}</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleUnlock}>
          <Text style={styles.primaryBtnText}>{t.unlockBiometric}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.privacyLinkBtn}
          onPress={() => setPrivacyModalVisible(true)}
        >
          <Text style={styles.privacyLinkText}>Política de Privacidade (100% Offline)</Text>
        </TouchableOpacity>
        <Text style={styles.watermarkText}>
          {AUTHOR_METADATA.copyright} • {getBuildWatermark()}
        </Text>

        {/* Modal Política de Privacidade Offline (Requisito Google Play) */}
        <Modal visible={privacyModalVisible} transparent animationType="fade">
          <View style={styles.overlay}>
            <View style={styles.dialog}>
              <Text style={styles.modalTitle}>Política de Privacidade</Text>
              <ScrollView style={{ maxHeight: 340 }}>
                <Text style={styles.dialogSub}>
                  Desenvolvedor: Jonathan Roberto • Pacote: com.jonathanpontes.cofreoffline
                </Text>
                <Text style={styles.dialogSub}>
                  1. Coleta Zero: Este aplicativo não possui permissão de acesso à internet (INTERNET bloqueada no AndroidManifest). Nenhum dado, senha, chave 2FA ou telemetria é enviado a servidores externos.
                </Text>
                <Text style={styles.dialogSub}>
                  2. Armazenamento Local: Seus dados permanecem cifrados (AES-256-CBC + HMAC-SHA256) no SQLite privado do dispositivo, protegidos pelo Android Keystore e biometria.
                </Text>
                <Text style={styles.dialogSub}>
                  3. Exclusão: Você pode apagar registros a qualquer momento no aplicativo ou remover todos os dados desinstalando o app.
                </Text>
                <Text style={styles.dialogSub}>
                  Versão web pública: https://jonathanpontes.github.io/protegido/
                </Text>
              </ScrollView>
              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 14 }]}
                onPress={() => setPrivacyModalVisible(false)}
              >
                <Text style={styles.primaryBtnText}>Fechar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t.title}</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.smallBtn} onPress={handleRunAudit}>
            <Text style={styles.smallBtnText}>Auditoria</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.smallBtn} onPress={() => setBackupModal('export')}>
            <Text style={styles.smallBtnText}>{t.export}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.smallBtn} onPress={() => setBackupModal('import')}>
            <Text style={styles.smallBtnText}>{t.import}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.smallBtn, styles.lockNowBtn]} onPress={lockVault}>
            <Text style={styles.lockNowText}>{t.lock}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <TextInput
        style={styles.searchInput}
        placeholder={t.searchPlaceholder}
        placeholderTextColor="#64748B"
        value={search}
        onChangeText={setSearch}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar}>
        {(['todos', 'email', 'banco', 'dados_pessoais', 'cartoes', 'notas'] as const).map((cat) => (
          <TouchableOpacity
            key={cat}
            style={[styles.chip, selectedFilter === cat && styles.chipActive]}
            onPress={() => setSelectedFilter(cat)}
          >
            <Text style={styles.chipText}>
              {cat === 'todos' ? t.all : CATEGORY_CONFIG[cat].label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <FlatList
        data={filteredRecords}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: 100 }}
        ListEmptyComponent={
          <Text style={styles.emptyText}>Nenhum registro encontrado nesta categoria.</Text>
        }
        renderItem={({ item }) => {
          const isRevealed = !!revealedIds[item.id];
          const isOutdated = Date.now() - item.payload.updatedAt > DAYS_180_MS;
          const catConfig = CATEGORY_CONFIG[item.payload.category] || CATEGORY_CONFIG.notas;
          const totpInfo = totpCodes[item.id];

          return (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.cardBadge}>{catConfig.label}</Text>
                  <Text style={styles.cardTitle}>{item.payload.title}</Text>
                </View>
                <TouchableOpacity
                  style={styles.revealBtn}
                  onPress={() => handleRevealItem(item.id)}
                >
                  <Text style={styles.revealBtnText}>{isRevealed ? t.hide : t.reveal}</Text>
                </TouchableOpacity>
              </View>

              {totpInfo && isRevealed && (
                <View style={styles.totpContainer}>
                  <Text style={styles.totpLabel}>2FA TOTP: {totpInfo.code}</Text>
                  <Text style={styles.totpTimer}>{totpInfo.remaining}s</Text>
                </View>
              )}

              {isOutdated && (
                <Text style={styles.warningText}>
                  Sem atualização há mais de 180 dias — considere renovar.
                </Text>
              )}

              {catConfig.fields.map((f) => {
                const val = item.payload.fields[f.key];
                if (!val) return null;
                const displayVal = f.sensitive && !isRevealed ? '••••••••••••' : val;

                return (
                  <View key={f.key} style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>{f.label}:</Text>
                    <Text style={styles.fieldValue}>{displayVal}</Text>
                    {isRevealed && (
                      <TouchableOpacity onPress={() => handleCopySecret(val, f.label)}>
                        <Text style={styles.copyLink}>{t.copy}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}

              <View style={styles.cardFooter}>
                <TouchableOpacity onPress={() => openEditEditor(item)}>
                  <Text style={styles.editLink}>Editar</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDelete(item.id)}>
                  <Text style={styles.deleteLink}>{t.delete}</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />

      <TouchableOpacity style={styles.fab} onPress={openNewEditor}>
        <Text style={styles.fabText}>{t.newRecord}</Text>
      </TouchableOpacity>

      {/* Modal Adicionar / Editar */}
      <Modal visible={editorVisible} animationType="slide">
        <SafeAreaView style={styles.modalContainer}>
          <ScrollView>
            <Text style={styles.modalTitle}>
              {editingId ? t.editRecord : t.newRecord}
            </Text>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar}>
              {(Object.keys(CATEGORY_CONFIG) as CategoryType[]).map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[styles.chip, category === cat && styles.chipActive]}
                  onPress={() => {
                    setCategory(cat);
                    if (!editingId) setFields({});
                  }}
                >
                  <Text style={styles.chipText}>{CATEGORY_CONFIG[cat].label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.inputLabel}>Título</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex: Conta Principal, CNH, Nubank..."
              placeholderTextColor="#64748B"
              value={title}
              onChangeText={setTitle}
            />

            <Text style={styles.inputLabel}>Chave secreta 2FA TOTP (opcional Base32)</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex: JBSWY3DPEHPK3PXP"
              placeholderTextColor="#64748B"
              value={totpSecret}
              onChangeText={setTotpSecret}
            />

            {CATEGORY_CONFIG[category].fields.map((f) => (
              <View key={f.key}>
                <View style={styles.labelRow}>
                  <Text style={styles.inputLabel}>{f.label}</Text>
                  {f.sensitive && (
                    <TouchableOpacity
                      onPress={() =>
                        setFields((prev) => ({ ...prev, [f.key]: generateStrongPassword(20) }))
                      }
                    >
                      <Text style={styles.genLink}>{t.generatePassword}</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <TextInput
                  style={[styles.input, f.multiline && { height: 80, textAlignVertical: 'top' }]}
                  placeholder={f.placeholder}
                  placeholderTextColor="#64748B"
                  multiline={f.multiline}
                  value={fields[f.key] || ''}
                  onChangeText={(txt) => setFields((prev) => ({ ...prev, [f.key]: txt }))}
                />
              </View>
            ))}

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 1, marginRight: 8 }]}
                onPress={handleSave}
              >
                <Text style={styles.primaryBtnText}>{t.save}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.cancelBtn, { flex: 1 }]}
                onPress={() => setEditorVisible(false)}
              >
                <Text style={styles.primaryBtnText}>{t.cancel}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Modal Backup PBKDF2 */}
      <Modal visible={backupModal !== null} transparent animationType="fade">
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={styles.modalTitle}>
              {backupModal === 'export' ? 'Exportar Backup (.cofre)' : 'Importar Backup (.cofre)'}
            </Text>
            <Text style={styles.dialogSub}>
              {backupModal === 'export'
                ? 'Defina uma senha para criptografar o arquivo .cofre (mín. 6 caracteres):'
                : 'Digite a senha usada ao criar o arquivo .cofre:'}
            </Text>
            <TextInput
              style={styles.input}
              secureTextEntry
              editable={!isBackupBusy}
              placeholder="Senha do backup (mín. 6 caracteres)"
              placeholderTextColor="#64748B"
              value={backupPassword}
              onChangeText={setBackupPassword}
            />

            {isBackupBusy ? (
              <View style={styles.busyBox}>
                <ActivityIndicator size="small" color="#38BDF8" />
                <Text style={styles.busyText}>
                  {backupModal === 'export'
                    ? 'Criptografando registros (PBKDF2)...'
                    : 'Descriptografando e importando...'}
                </Text>
              </View>
            ) : backupModal === 'export' ? (
              <View style={{ marginTop: 18, gap: 10 }}>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => handleBackupAction('save')}
                >
                  <Text style={styles.primaryBtnText}>Salvar na Pasta (Downloads)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => handleBackupAction('share')}
                >
                  <Text style={styles.secondaryBtnText}>Compartilhar Arquivo</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => {
                    setBackupModal(null);
                    setBackupPassword('');
                  }}
                >
                  <Text style={styles.primaryBtnText}>{t.cancel}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={[styles.primaryBtn, { flex: 1, marginRight: 8 }]}
                  onPress={() => handleBackupAction('save')}
                >
                  <Text style={styles.primaryBtnText}>Escolher Arquivo</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.cancelBtn, { flex: 1 }]}
                  onPress={() => {
                    setBackupModal(null);
                    setBackupPassword('');
                  }}
                >
                  <Text style={styles.primaryBtnText}>{t.cancel}</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Modal Auditoria */}
      <Modal visible={auditModalVisible} transparent animationType="fade">
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={styles.modalTitle}>{t.audit}</Text>
            {auditResult && (
              <ScrollView style={{ maxHeight: 300 }}>
                <Text style={styles.dialogSub}>Total de Registros: {auditResult.totalRecords}</Text>
                <Text style={styles.dialogSub}>Senhas Fracas: {auditResult.weakPasswords.length > 0 ? auditResult.weakPasswords.join(', ') : 'Nenhuma'}</Text>
                <Text style={styles.dialogSub}>Senhas Reutilizadas: {auditResult.reusedPasswords.length > 0 ? auditResult.reusedPasswords.join(', ') : 'Nenhuma'}</Text>
                <Text style={styles.dialogSub}>Desatualizados ({'>'}180 dias): {auditResult.outdatedRecords.length > 0 ? auditResult.outdatedRecords.join(', ') : 'Nenhum'}</Text>
              </ScrollView>
            )}
            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 16 }]}
              onPress={() => setAuditModalVisible(false)}
            >
              <Text style={styles.primaryBtnText}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  lockContainer: { flex: 1, backgroundColor: '#0F172A', justifyContent: 'center', alignItems: 'center', padding: 24 },
  lockTitle: { color: '#F8FAFC', fontSize: 28, fontWeight: '700', marginBottom: 8 },
  lockSub: { color: '#94A3B8', fontSize: 14, marginBottom: 32 },
  privacyLinkBtn: { marginTop: 18, paddingVertical: 8, paddingHorizontal: 14 },
  privacyLinkText: { color: '#38BDF8', fontSize: 13, textDecorationLine: 'underline' },
  watermarkText: { color: '#475569', fontSize: 11, marginTop: 24 },
  container: { flex: 1, backgroundColor: '#0F172A', paddingHorizontal: 16, paddingTop: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  headerTitle: { color: '#F8FAFC', fontSize: 22, fontWeight: '700' },
  headerActions: { flexDirection: 'row', gap: 6 },
  smallBtn: { backgroundColor: '#1E293B', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  smallBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '600' },
  lockNowBtn: { backgroundColor: '#3F1D24' },
  lockNowText: { color: '#FCA5A5', fontSize: 12, fontWeight: '600' },
  searchInput: { backgroundColor: '#1E293B', color: '#F8FAFC', borderRadius: 10, padding: 12, marginBottom: 10 },
  filterBar: { maxHeight: 42, marginBottom: 12 },
  chip: { backgroundColor: '#1E293B', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, marginRight: 8 },
  chipActive: { backgroundColor: '#2563EB' },
  chipText: { color: '#F8FAFC', fontSize: 13, fontWeight: '600' },
  emptyText: { color: '#64748B', textAlign: 'center', marginTop: 40, fontSize: 14 },
  card: { backgroundColor: '#1E293B', borderRadius: 12, padding: 14, marginBottom: 12 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardBadge: { color: '#38BDF8', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  cardTitle: { color: '#F8FAFC', fontSize: 17, fontWeight: '700' },
  revealBtn: { backgroundColor: '#334155', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  revealBtnText: { color: '#F8FAFC', fontSize: 12, fontWeight: '600' },
  totpContainer: { backgroundColor: '#0F172A', padding: 8, borderRadius: 8, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totpLabel: { color: '#34D399', fontSize: 14, fontWeight: '700', fontFamily: 'monospace' },
  totpTimer: { color: '#94A3B8', fontSize: 12 },
  warningText: { color: '#FBBF24', fontSize: 12, marginBottom: 8 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 3, gap: 6 },
  fieldLabel: { color: '#94A3B8', fontSize: 13 },
  fieldValue: { color: '#F8FAFC', fontSize: 13, flex: 1 },
  copyLink: { color: '#38BDF8', fontSize: 12, fontWeight: '600' },
  cardFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16, marginTop: 10, borderTopWidth: 1, borderTopColor: '#334155', paddingTop: 8 },
  editLink: { color: '#93C5FD', fontSize: 13 },
  deleteLink: { color: '#F87171', fontSize: 13 },
  fab: { position: 'absolute', bottom: 24, right: 20, backgroundColor: '#2563EB', paddingHorizontal: 20, paddingVertical: 14, borderRadius: 30 },
  fabText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
  modalContainer: { flex: 1, backgroundColor: '#0F172A', padding: 20 },
  modalTitle: { color: '#F8FAFC', fontSize: 20, fontWeight: '700', marginBottom: 14 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inputLabel: { color: '#CBD5E1', fontSize: 13, marginBottom: 6, marginTop: 10 },
  genLink: { color: '#34D399', fontSize: 12, fontWeight: '600', marginTop: 10 },
  input: { backgroundColor: '#1E293B', color: '#F8FAFC', borderRadius: 10, padding: 12 },
  modalButtons: { flexDirection: 'row', marginTop: 24, marginBottom: 32 },
  primaryBtn: { backgroundColor: '#2563EB', paddingVertical: 14, paddingHorizontal: 20, borderRadius: 10, alignItems: 'center' },
  secondaryBtn: { backgroundColor: '#0F766E', paddingVertical: 13, paddingHorizontal: 20, borderRadius: 10, alignItems: 'center' },
  secondaryBtnText: { color: '#ECFEFF', fontWeight: '700', fontSize: 14 },
  cancelBtn: { backgroundColor: '#475569', paddingVertical: 14, paddingHorizontal: 20, borderRadius: 10, alignItems: 'center' },
  primaryBtnText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
  busyBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 20, paddingVertical: 12 },
  busyText: { color: '#38BDF8', fontSize: 13, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  dialog: { backgroundColor: '#1E293B', borderRadius: 14, padding: 20 },
  dialogSub: { color: '#CBD5E1', fontSize: 13, marginBottom: 12 },
});
