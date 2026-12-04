import React, { useEffect, useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  AppState,
  SafeAreaView,
  StatusBar,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import {
  initDatabase,
  getAllCredentials,
  insertCredential,
  updateCredential,
  deleteCredential,
  CredentialRecord,
  Category,
} from './src/database/db';
import { authenticateBiometrics } from './src/security/biometrics';
import { encryptPassword, decryptPassword } from './src/security/crypto';

const CATEGORIES: Category[] = ['Banco', 'E-mail', 'Outros'];

export default function App() {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [credentials, setCredentials] = useState<CredentialRecord[]>([]);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<'Todos' | Category>('Todos');
  const [revealedPasswords, setRevealedPasswords] = useState<Record<number, string>>({});

  const [modalVisible, setModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<CredentialRecord | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('Banco');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [notes, setNotes] = useState('');

  const hideTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    initDatabase();
    handleUnlock();

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        setIsUnlocked(false);
        setRevealedPasswords({});
        setModalVisible(false);
      }
    });

    return () => {
      subscription.remove();
      Object.values(hideTimers.current).forEach(clearTimeout);
    };
  }, []);

  const loadVault = () => {
    setCredentials(getAllCredentials());
  };

  const handleUnlock = async () => {
    const ok = await authenticateBiometrics('Desbloquear Cofre de Senhas');
    if (ok) {
      loadVault();
      setIsUnlocked(true);
    }
  };

  const handleToggleReveal = async (item: CredentialRecord) => {
    if (revealedPasswords[item.id]) {
      setRevealedPasswords((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      return;
    }

    const ok = await authenticateBiometrics(`Visualizar senha: ${item.title}`);
    if (!ok) return;

    const plain = await decryptPassword(item.encrypted_password);
    setRevealedPasswords((prev) => ({ ...prev, [item.id]: plain }));

    if (hideTimers.current[item.id]) clearTimeout(hideTimers.current[item.id]);
    hideTimers.current[item.id] = setTimeout(() => {
      setRevealedPasswords((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
    }, 15000);
  };

  const handleCopyPassword = async (item: CredentialRecord) => {
    const ok = await authenticateBiometrics(`Copiar senha: ${item.title}`);
    if (!ok) return;

    const plain = await decryptPassword(item.encrypted_password);
    await Clipboard.setStringAsync(plain);
    Alert.alert('Copiado', `Senha de "${item.title}" copiada para a área de transferência.`);
  };

  const openCreateModal = () => {
    setEditingItem(null);
    setTitle('');
    setCategory('Banco');
    setUsername('');
    setPassword('');
    setNotes('');
    setModalVisible(true);
  };

  const openEditModal = async (item: CredentialRecord) => {
    const ok = await authenticateBiometrics(`Acessar edição: ${item.title}`);
    if (!ok) return;

    const plain = await decryptPassword(item.encrypted_password);
    setEditingItem(item);
    setTitle(item.title);
    setCategory(item.category);
    setUsername(item.username);
    setPassword(plain);
    setNotes(item.notes);
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!title.trim() || !username.trim() || !password.trim()) {
      Alert.alert('Campos obrigatórios', 'Preencha título, usuário/conta e senha.');
      return;
    }

    const reason = editingItem
      ? `Confirmar alteração em: ${title.trim()}`
      : `Confirmar criação de: ${title.trim()}`;

    const ok = await authenticateBiometrics(reason);
    if (!ok) return;

    const encrypted = await encryptPassword(password);

    if (editingItem) {
      updateCredential(
        editingItem.id,
        title.trim(),
        category,
        username.trim(),
        encrypted,
        notes.trim()
      );
    } else {
      insertCredential(
        title.trim(),
        category,
        username.trim(),
        encrypted,
        notes.trim()
      );
    }

    setModalVisible(false);
    setRevealedPasswords({});
    loadVault();
  };

  const handleDelete = (item: CredentialRecord) => {
    Alert.alert(
      'Excluir credencial',
      `Deseja remover "${item.title}" permanentemente?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            const ok = await authenticateBiometrics(`Excluir credencial: ${item.title}`);
            if (!ok) return;

            deleteCredential(item.id);
            loadVault();
          },
        },
      ]
    );
  };

  const generateStrongPassword = () => {
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
    const bytes = Crypto.getRandomBytes(16);
    let generated = '';
    for (let i = 0; i < bytes.length; i++) {
      generated += charset[bytes[i] % charset.length];
    }
    setPassword(generated);
  };

  const filteredList = credentials.filter((item) => {
    const matchesCategory = filterCategory === 'Todos' || item.category === filterCategory;
    const term = search.toLowerCase();
    const matchesSearch =
      item.title.toLowerCase().includes(term) ||
      item.username.toLowerCase().includes(term);
    return matchesCategory && matchesSearch;
  });

  if (!isUnlocked) {
    return (
      <SafeAreaView style={styles.lockContainer}>
        <StatusBar barStyle="light-content" backgroundColor="#0F172A" />
        <View style={styles.lockBox}>
          <Ionicons name="shield-checkmark" size={72} color="#38BDF8" />
          <Text style={styles.lockTitle}>Cofre Offline</Text>
          <Text style={styles.lockSubtitle}>
            Dados criptografados localmente. Autentique-se com a biometria para entrar.
          </Text>
          <TouchableOpacity style={styles.unlockButton} onPress={handleUnlock}>
            <Ionicons name="finger-print" size={24} color="#0F172A" />
            <Text style={styles.unlockButtonText}>Entrar com Biometria</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />

      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Cofre de Senhas</Text>
          <Text style={styles.headerSub}>100% Offline • AES-256</Text>
        </View>
        <TouchableOpacity
          style={styles.lockNowButton}
          onPress={() => {
            setIsUnlocked(false);
            setRevealedPasswords({});
          }}
        >
          <Ionicons name="lock-closed" size={20} color="#F8FAFC" />
        </TouchableOpacity>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color="#94A3B8" />
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar banco, e-mail ou usuário..."
          placeholderTextColor="#64748B"
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <View style={styles.filterRow}>
        {(['Todos', ...CATEGORIES] as const).map((cat) => (
          <TouchableOpacity
            key={cat}
            style={[
              styles.filterChip,
              filterCategory === cat && styles.filterChipActive,
            ]}
            onPress={() => setFilterCategory(cat)}
          >
            <Text
              style={[
                styles.filterText,
                filterCategory === cat && styles.filterTextActive,
              ]}
            >
              {cat}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={filteredList}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={{ paddingBottom: 90 }}
        ListEmptyComponent={
          <Text style={styles.emptyText}>Nenhuma credencial cadastrada.</Text>
        }
        renderItem={({ item }) => {
          const revealed = revealedPasswords[item.id];
          return (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{item.category}</Text>
                </View>
                <View style={styles.cardActions}>
                  <TouchableOpacity onPress={() => openEditModal(item)} style={styles.iconBtn}>
                    <Ionicons name="create-outline" size={20} color="#38BDF8" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => handleDelete(item)} style={styles.iconBtn}>
                    <Ionicons name="trash-outline" size={20} color="#F87171" />
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardUser}>{item.username}</Text>

              <View style={styles.passwordRow}>
                <Text style={styles.passwordValue}>
                  {revealed ? revealed : '••••••••••••'}
                </Text>
                <View style={styles.cardActions}>
                  <TouchableOpacity
                    onPress={() => handleToggleReveal(item)}
                    style={styles.iconBtn}
                  >
                    <Ionicons
                      name={revealed ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color="#E2E8F0"
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleCopyPassword(item)}
                    style={styles.iconBtn}
                  >
                    <Ionicons name="copy-outline" size={20} color="#34D399" />
                  </TouchableOpacity>
                </View>
              </View>

              {item.notes ? <Text style={styles.cardNotes}>{item.notes}</Text> : null}
            </View>
          );
        }}
      />

      <TouchableOpacity style={styles.fab} onPress={openCreateModal}>
        <Ionicons name="add" size={28} color="#0F172A" />
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {editingItem ? 'Alterar Credencial' : 'Nova Credencial'}
            </Text>

            <Text style={styles.label}>Categoria</Text>
            <View style={styles.filterRow}>
              {CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[
                    styles.filterChip,
                    category === cat && styles.filterChipActive,
                  ]}
                  onPress={() => setCategory(cat)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      category === cat && styles.filterTextActive,
                    ]}
                  >
                    {cat}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Nome (Ex: Nubank, Gmail Principal)</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder="Nome do serviço ou banco"
              placeholderTextColor="#64748B"
            />

            <Text style={styles.label}>Usuário / E-mail / CPF / Agência e Conta</Text>
            <TextInput
              style={styles.input}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              placeholder="Identificador de login"
              placeholderTextColor="#64748B"
            />

            <View style={styles.passwordLabelRow}>
              <Text style={styles.label}>Senha</Text>
              <TouchableOpacity onPress={generateStrongPassword}>
                <Text style={styles.generateLink}>Gerar senha forte</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              placeholder="Digite ou gere a senha"
              placeholderTextColor="#64748B"
            />

            <Text style={styles.label}>Observações (Opcional)</Text>
            <TextInput
              style={styles.input}
              value={notes}
              onChangeText={setNotes}
              placeholder="Ex: Senha do cartão, palavra-chave..."
              placeholderTextColor="#64748B"
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
                <Ionicons name="finger-print" size={18} color="#0F172A" />
                <Text style={styles.saveBtnText}>Confirmar e Salvar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  lockContainer: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    padding: 24,
  },
  lockBox: {
    alignItems: 'center',
    backgroundColor: '#1E293B',
    padding: 32,
    borderRadius: 20,
  },
  lockTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#F8FAFC',
    marginTop: 16,
  },
  lockSubtitle: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  unlockButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#38BDF8',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    gap: 8,
  },
  unlockButtonText: {
    color: '#0F172A',
    fontWeight: '700',
    fontSize: 16,
  },
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  headerSub: {
    fontSize: 12,
    color: '#38BDF8',
  },
  lockNowButton: {
    backgroundColor: '#1E293B',
    padding: 10,
    borderRadius: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    marginLeft: 8,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#1E293B',
  },
  filterChipActive: {
    backgroundColor: '#38BDF8',
  },
  filterText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  filterTextActive: {
    color: '#0F172A',
  },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  badge: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 12,
  },
  iconBtn: {
    padding: 4,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  cardUser: {
    fontSize: 14,
    color: '#CBD5E1',
    marginTop: 2,
  },
  passwordRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 10,
  },
  passwordValue: {
    color: '#F8FAFC',
    fontSize: 15,
    fontFamily: 'monospace',
  },
  cardNotes: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 8,
  },
  emptyText: {
    color: '#64748B',
    textAlign: 'center',
    marginTop: 40,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#38BDF8',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 14,
  },
  label: {
    color: '#CBD5E1',
    fontSize: 13,
    marginBottom: 6,
  },
  passwordLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  generateLink: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#0F172A',
    color: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  cancelBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  cancelBtnText: {
    color: '#94A3B8',
    fontWeight: '600',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    gap: 6,
  },
  saveBtnText: {
    color: '#0F172A',
    fontWeight: '700',
  },
});
