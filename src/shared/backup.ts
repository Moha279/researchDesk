export interface BackupStatus {
  lastBackupAt: string | null;
  folder: string;
  lastError: string | null;
}
