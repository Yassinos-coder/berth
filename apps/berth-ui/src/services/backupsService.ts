import { BaseApiClient } from '@/services/baseApiClient';
import type {
  Backup,
  BackupDestination,
  BackupDestinationInput,
  BackupKeyInfo,
  BackupPolicy,
  BackupSubject,
  DataRows,
  DataTables,
} from '@/interfaces/backups';

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';
const json = (body: unknown, method = 'POST') => ({ method, body: JSON.stringify(body) });

class BackupsService extends BaseApiClient {
  protected resource = 'backups';

  list(subject?: string): Promise<Backup[]> {
    return this.request(subject ? `?subject=${encodeURIComponent(subject)}` : '');
  }

  subjects(): Promise<BackupSubject[]> {
    return this.request('/subjects');
  }

  run(subject: string): Promise<{ backupId: string }> {
    return this.request(`/run/${encodeURIComponent(subject)}`, { method: 'POST' });
  }

  checkPassword(id: string, password: string): Promise<void> {
    return this.request(`/${id}/check-password`, json({ password }));
  }

  restore(id: string, body: { password: string; targetServiceId?: string; pointInTime?: string }): Promise<void> {
    return this.request(`/${id}/restore`, json(body));
  }

  remove(id: string): Promise<void> {
    return this.request(`/${id}`, { method: 'DELETE' });
  }

  import(subject: string, file: File): Promise<{ backupId: string; encrypted: boolean }> {
    const query = new URLSearchParams({ subject, fileName: file.name });
    return this.request(`/import?${query.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    });
  }

  downloadUrl(id: string): string {
    return `${API_BASE}/backups/${id}/download`;
  }
}

class BackupKeyService extends BaseApiClient {
  protected resource = 'backup-key';

  info(): Promise<BackupKeyInfo> {
    return this.request('');
  }

  setup(password: string): Promise<BackupKeyInfo> {
    return this.request('', json({ password }));
  }

  changePassword(currentPassword: string, newPassword: string): Promise<void> {
    return this.request('/password', json({ currentPassword, newPassword }, 'PUT'));
  }
}

class BackupDestinationsService extends BaseApiClient {
  protected resource = 'backup-destinations';

  list(): Promise<BackupDestination[]> {
    return this.request('');
  }

  create(input: BackupDestinationInput): Promise<BackupDestination> {
    return this.request('', json(input));
  }

  test(id: string): Promise<BackupDestination> {
    return this.request(`/${id}/test`, { method: 'POST' });
  }

  forgetHost(id: string): Promise<BackupDestination> {
    return this.request(`/${id}/forget-host`, { method: 'POST' });
  }

  remove(id: string): Promise<void> {
    return this.request(`/${id}`, { method: 'DELETE' });
  }
}

class BackupPoliciesService extends BaseApiClient {
  protected resource = 'backup-policies';

  save(subject: string, policy: BackupPolicy): Promise<BackupPolicy> {
    return this.request(`/${encodeURIComponent(subject)}`, json(policy, 'PUT'));
  }

  remove(subject: string): Promise<void> {
    return this.request(`/${encodeURIComponent(subject)}`, { method: 'DELETE' });
  }
}

class DataService extends BaseApiClient {
  protected resource = 'services';

  tables(serviceId: string, database: string): Promise<DataTables> {
    return this.request(`/${serviceId}/data/tables?${new URLSearchParams({ database }).toString()}`);
  }

  rows(serviceId: string, database: string, schema: string, table: string, offset: number): Promise<DataRows> {
    const query = new URLSearchParams({ database, schema, table, offset: String(offset) });
    return this.request(`/${serviceId}/data/rows?${query.toString()}`);
  }
}

export const backupsService = new BackupsService();
export const backupKeyService = new BackupKeyService();
export const backupDestinationsService = new BackupDestinationsService();
export const backupPoliciesService = new BackupPoliciesService();
export const dataService = new DataService();
