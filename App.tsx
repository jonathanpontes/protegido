import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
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
import * as ScreenCapture from 'expo-screen-capture';
import * as Clipboard from 'expo-clipboard';
import {
  bytesToHex,
  decryptString,
  encryptString,
  generateStrongPassword,
} from './src/security/cryptoEngine';
import { AUTHOR_METADATA, getBuildWatermark } from './src/security/authorSignature';
import { CATEGORY_CONFIG, CategoryType, VaultPayload } from './src/types/vault';
import { exportEncryptedBackup, importEncryptedBackup } from './src/utils/backupService';

const KEYSTORE_ALIAS = 'cofre_offline_master_key_v1';
const DAYS_180_MS = 180 * 24 * 60 * 60 * 1000;

interface DecryptedRow {
  id: string;
  payload: VaultPayload;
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

  const [backupModal, setBackupModal] = useState<'export' | 'import' | null>(null);
  const [backupPassword, setBackupPassword] = useState('');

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
    setIsLocked(true);
  };

  // 1. Bloqueia prints de tela e prévia no carrossel de apps recentes (FLAG_SECURE)
  useEffect(() => {
    ScreenCapture.preventScreenCaptureAsync();
  }, []);

  // 2. Bloqueio automático ao trocar de aba / minimizar o aplicativo
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        lockVault();
      }
    });
    return () => sub.remove();
  }, []);

  const getDb = async () => {
    if (!dbRef.current) {
      const db = await SQLite.openDatabaseAsync('cofre_offline.db');
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS vault_items (
          id TEXT PRIMARY KEY NOT NULL,
          encrypted_data TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);
      dbRef.current = db;
    }
    return dbRef.current;
  };

  // 3. Biometria obrigatória no login / desbloqueio
  const handleUnlock = async () => {
    const auth = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Desbloquear Cofre Offline',
      cancelLabel: 'Cancelar',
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
    const rows = await db.getAllAsync<{ id: string; encrypted_data: string }>(
      'SELECT id, encrypted_data FROM vault_items ORDER BY updated_at DESC'
    );
    const decrypted: DecryptedRow[] = rows.map((r) => ({
      id: r.id,
      payload: JSON.parse(decryptString(r.encrypted_data, keyHex)) as VaultPayload,
    }));
    setRecords(decrypted);
  };

  // 4. Salvar SEM exigir biometria novamente (usa sessão ativa em RAM)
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
    const db = await getDb();
    const id = editingId ?? bytesToHex(Crypto.getRandomBytes(8));

    await db.runAsync(
      'INSERT OR REPLACE INTO vault_items (id, encrypted_data, updated_at) VALUES (?, ?, ?)',
      [id, encrypted, now]
    );

    await loadAllRecords(masterKeyRef.current);
    setEditorVisible(false);
    setEditingId(null);
    setTitle('');
    setFields({});
  };

  // 5. Visualizar dados sensíveis EXIGE biometria pontual
  const handleRevealItem = async (id: string) => {
    if (revealedIds[id]) {
      setRevealedIds((prev) => ({ ...prev, [id]: false }));
      return;
    }
    const auth = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Confirme sua digital para visualizar os dados',
      cancelLabel: 'Cancelar',
    });
    if (auth.success) {
      setRevealedIds((prev) => ({ ...prev, [id]: true }));
    }
  };

  // Copiar com auto-limpeza da área de transferência após 25s
  const handleCopySecret = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value);
    if (clipboardTimerRef.current) {
      clearTimeout(clipboardTimerRef.current);
    }
    Alert.alert('Copiado', `${label} copiado. Será apagado da área de transferência em 25s.`);
    clipboardTimerRef.current = setTimeout(() => {
      Clipboard.setStringAsync('');
    }, 25_000);
  };

  const openNewEditor = () => {
    setEditingId(null);
    setCategory('email');
    setTitle('');
    setFields({});
    setEditorVisible(true);
  };

  const openEditEditor = (item: DecryptedRow) => {
    setEditingId(item.id);
    setCategory(item.payload.category);
    setTitle(item.payload.title);
    setFields({ ...item.payload.fields });
    setEditorVisible(true);
  };

  const handleDelete = (id: string) => {
    Alert.alert('Excluir registro', 'Tem certeza que deseja apagar permanentemente?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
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

  const handleBackupAction = async () => {
    if (backupPassword.length < 8) {
      Alert.alert('Senha curta', 'Use pelo menos 8 caracteres para proteger o backup.');
      return;
    }
    try {
      if (backupModal === 'export') {
        await exportEncryptedBackup(
          records.map((r) => r.payload),
          backupPassword
        );
      } else if (backupModal === 'import' && masterKeyRef.current) {
        const imported = await importEncryptedBackup(backupPassword);
        if (imported) {
          const db = await getDb();
          for (const item of imported) {
            const id = bytesToHex(Crypto.getRandomBytes(8));
            const enc = encryptString(JSON.stringify(item), masterKeyRef.current);
            await db.runAsync(
              'INSERT INTO vault_items (id, encrypted_data, updated_at) VALUES (?, ?, ?)',
              [id, enc, item.updatedAt || Date.now()]
            );
          }
          await loadAllRecords(masterKeyRef.current);
          Alert.alert('Sucesso', `${imported.length} registros importados com sucesso.`);
        }
      }
      setBackupModal(null);
      setBackupPassword('');
    } catch {
      Alert.alert('Erro', 'Senha incorreta ou arquivo .cofre corrompido.');
    }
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
        <Text style={styles.lockTitle}>Cofre Offline</Text>
        <Text style={styles.lockSub}>100% Local • Zero Internet • AES-256</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleUnlock}>
          <Text style={styles.primaryBtnText}>Desbloquear com Digital</Text>
        </TouchableOpacity>
        <Text style={styles.watermarkText}>
          {AUTHOR_METADATA.copyright} • {getBuildWatermark()}
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Cofre Offline</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.smallBtn} onPress={() => setBackupModal('export')}>
            <Text style={styles.smallBtnText}>Exportar</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.smallBtn} onPress={() => setBackupModal('import')}>
            <Text style={styles.smallBtnText}>Importar</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.smallBtn, styles.lockNowBtn]} onPress={lockVault}>
            <Text style={styles.lockNowText}>Travar</Text>
          </TouchableOpacity>
        </View>
      </View>

      <TextInput
        style={styles.searchInput}
        placeholder="Buscar por título..."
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
              {cat === 'todos' ? 'Todos' : CATEGORY_CONFIG[cat].label}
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
                  <Text style={styles.revealBtnText}>{isRevealed ? 'Ocultar' : 'Ver Dados'}</Text>
                </TouchableOpacity>
              </View>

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
                        <Text style={styles.copyLink}>Copiar</Text>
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
                  <Text style={styles.deleteLink}>Excluir</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />

      <TouchableOpacity style={styles.fab} onPress={openNewEditor}>
        <Text style={styles.fabText}>+ Novo Registro</Text>
      </TouchableOpacity>

      {/* Modal Adicionar / Editar */}
      <Modal visible={editorVisible} animationType="slide">
        <SafeAreaView style={styles.modalContainer}>
          <ScrollView>
            <Text style={styles.modalTitle}>
              {editingId ? 'Editar Registro' : 'Novo Registro'}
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
                      <Text style={styles.genLink}>Gerar Senha Forte</Text>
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
                <Text style={styles.primaryBtnText}>Salvar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.cancelBtn, { flex: 1 }]}
                onPress={() => setEditorVisible(false)}
              >
                <Text style={styles.primaryBtnText}>Cancelar</Text>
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
              Digite uma senha forte para derivar a chave PBKDF2 deste arquivo:
            </Text>
            <TextInput
              style={styles.input}
              secureTextEntry
              placeholder="Senha do backup (mín. 8 caracteres)"
              placeholderTextColor="#64748B"
              value={backupPassword}
              onChangeText={setBackupPassword}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 1, marginRight: 8 }]}
                onPress={handleBackupAction}
              >
                <Text style={styles.primaryBtnText}>Confirmar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.cancelBtn, { flex: 1 }]}
                onPress={() => {
                  setBackupModal(null);
                  setBackupPassword('');
                }}
              >
                <Text style={styles.primaryBtnText}>Cancelar</Text>
              </TouchableOpacity>
            </View>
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
  watermarkText: { color: '#475569', fontSize: 11, marginTop: 36 },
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
  cancelBtn: { backgroundColor: '#475569', paddingVertical: 14, paddingHorizontal: 20, borderRadius: 10, alignItems: 'center' },
  primaryBtnText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  dialog: { backgroundColor: '#1E293B', borderRadius: 14, padding: 20 },
  dialogSub: { color: '#CBD5E1', fontSize: 13, marginBottom: 12 },
});
