import { BaseApiClient } from '@/services/baseApiClient';
import type {
  ConfigDetection,
  ConfigExport,
  ConfigStack,
  ConfigStackSync,
  ServiceConfigStatus,
} from '@/interfaces';

export interface ConfigSecretValue {
  key: string;
  value: string;
}

export interface ConfigStackServiceInput {
  /** The service key in a multi-service file; left out for a single-service file. */
  key?: string;
  name?: string;
  skip?: boolean;
  secrets?: ConfigSecretValue[];
  /** Settings changed before the first deploy, in berth.json shape. */
  overrides?: Record<string, unknown>;
}

export interface CreateConfigStackPayload {
  serverId: string;
  environmentId?: string;
  repo?: string;
  branch?: string;
  path?: string;
  /** A pasted berth.json, for a stack that does not follow a repository. */
  document?: string;
  services?: ConfigStackServiceInput[];
}

export interface SyncConfigStackPayload {
  document?: string;
  services?: { key: string; secrets: ConfigSecretValue[] }[];
}

/** berth.json files: detection, preview and the stacks deployed from them. */
class ConfigService extends BaseApiClient {
  protected resource = 'config';

  detect(repo: string, branch: string, rootDirectory?: string): Promise<ConfigDetection> {
    const params = new URLSearchParams({ repo, branch });
    if (rootDirectory) params.set('rootDirectory', rootDirectory);
    return this.get<ConfigDetection>(`/detect?${params.toString()}`);
  }

  stack(id: string): Promise<ConfigStack> {
    return this.get<ConfigStack>(`/stacks/${id}`);
  }

  preview(document: string): Promise<ConfigDetection> {
    return this.post<ConfigDetection>('/preview', { document });
  }

  createStack(payload: CreateConfigStackPayload): Promise<ConfigStack> {
    return this.post<ConfigStack>('/stacks', payload);
  }

  syncStack(id: string, payload: SyncConfigStackPayload = {}): Promise<ConfigStackSync> {
    return this.post<ConfigStackSync>(`/stacks/${id}/sync`, payload);
  }

  removeStack(id: string): Promise<void> {
    return this.delete<void>(`/stacks/${id}`);
  }
}

/** The berth.json state of one service. */
class ServiceConfigService extends BaseApiClient {
  protected resource = 'services';

  status(serviceId: string): Promise<ServiceConfigStatus> {
    return this.get<ServiceConfigStatus>(`/${serviceId}/config`);
  }

  export(serviceId: string): Promise<ConfigExport> {
    return this.get<ConfigExport>(`/${serviceId}/config/export`);
  }

  link(serviceId: string, path?: string): Promise<ServiceConfigStatus> {
    return this.post<ServiceConfigStatus>(`/${serviceId}/config/link`, path ? { path } : {});
  }

  revert(serviceId: string, paths?: string[]): Promise<ServiceConfigStatus> {
    return this.post<ServiceConfigStatus>(`/${serviceId}/config/revert`, paths ? { paths } : {});
  }

  unlink(serviceId: string): Promise<void> {
    return this.delete<void>(`/${serviceId}/config`);
  }
}

export const configService = new ConfigService();
export const serviceConfigService = new ServiceConfigService();
