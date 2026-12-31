import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { NotFoundError, ValidationError } from '../repo.ts';
import type { McpCode } from '../../shared/mcp.ts';

interface CodeRow {
  id: number;
  label: string;
  can_save: number;
  created_at: string;
  last_used_at: string | null;
}

export interface McpCodesRepo {
  create(label: unknown, canSave: unknown): { code: McpCode; token: string };
  list(): McpCode[];
  remove(id: number): void;
  verify(token: string): { canSave: boolean } | null;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function toCode(row: CodeRow): McpCode {
  return {
    id: row.id,
    label: row.label,
    canSave: row.can_save === 1,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  };
}

/** Stores named MCP codes as SHA-256 hashes only; the plain token is returned once on create. */
export function createMcpCodes(db: DatabaseSync): McpCodesRepo {
  const insertStmt = db.prepare(
    'INSERT INTO mcp_codes (label, token_hash, can_save, created_at) VALUES (?, ?, ?, ?)',
  );
  const listStmt = db.prepare(
    'SELECT id, label, can_save, created_at, last_used_at FROM mcp_codes ORDER BY id DESC',
  );
  const deleteStmt = db.prepare('DELETE FROM mcp_codes WHERE id = ?');
  const findByHashStmt = db.prepare('SELECT id, can_save FROM mcp_codes WHERE token_hash = ?');
  const touchUsedStmt = db.prepare('UPDATE mcp_codes SET last_used_at = ? WHERE id = ?');

  return {
    create(label: unknown, canSave: unknown): { code: McpCode; token: string } {
      if (typeof label !== 'string') throw new ValidationError('Give this code a name.');
      const trimmed = label.trim();
      if (trimmed.length < 1 || trimmed.length > 80) {
        throw new ValidationError('Code name must be between 1 and 80 characters.');
      }
      const allowSave = canSave === true;
      const token = `bp_${randomBytes(32).toString('base64url')}`;
      const tokenHash = hashToken(token);
      const createdAt = new Date().toISOString();
      const info = insertStmt.run(trimmed, tokenHash, allowSave ? 1 : 0, createdAt);
      const id = Number(info.lastInsertRowid);
      return {
        code: {
          id,
          label: trimmed,
          canSave: allowSave,
          createdAt,
          lastUsedAt: null,
        },
        token,
      };
    },

    list(): McpCode[] {
      const rows = listStmt.all() as unknown as CodeRow[];
      return rows.map(toCode);
    },

    remove(id: number): void {
      const info = deleteStmt.run(id);
      if (info.changes === 0) throw new NotFoundError('Code not found.');
    },

    verify(token: string): { canSave: boolean } | null {
      if (typeof token !== 'string' || !token) return null;
      const row = findByHashStmt.get(hashToken(token)) as { id: number; can_save: number } | undefined;
      if (!row) return null;
      touchUsedStmt.run(new Date().toISOString(), row.id);
      return { canSave: row.can_save === 1 };
    },
  };
}
