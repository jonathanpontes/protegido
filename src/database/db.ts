import * as SQLite from 'expo-sqlite';

export type Category = 'Banco' | 'E-mail' | 'Outros';

export interface CredentialRecord {
  id: number;
  title: string;
  category: Category;
  username: string;
  encrypted_password: string;
  notes: string;
  updated_at: string;
}

const db = SQLite.openDatabaseSync('cofre_senhas.db');

export function initDatabase(): void {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS credentials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      username TEXT NOT NULL,
      encrypted_password TEXT NOT NULL,
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );
  `);
}

export function getAllCredentials(): CredentialRecord[] {
  return db.getAllSync<CredentialRecord>(
    'SELECT * FROM credentials ORDER BY title COLLATE NOCASE ASC;'
  );
}

export function insertCredential(
  title: string,
  category: Category,
  username: string,
  encryptedPassword: string,
  notes: string
): void {
  const now = new Date().toISOString();
  db.runSync(
    'INSERT INTO credentials (title, category, username, encrypted_password, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
    [title, category, username, encryptedPassword, notes, now]
  );
}

export function updateCredential(
  id: number,
  title: string,
  category: Category,
  username: string,
  encryptedPassword: string,
  notes: string
): void {
  const now = new Date().toISOString();
  db.runSync(
    'UPDATE credentials SET title = ?, category = ?, username = ?, encrypted_password = ?, notes = ?, updated_at = ? WHERE id = ?;',
    [title, category, username, encryptedPassword, notes, now, id]
  );
}

export function deleteCredential(id: number): void {
  db.runSync('DELETE FROM credentials WHERE id = ?;', [id]);
}
