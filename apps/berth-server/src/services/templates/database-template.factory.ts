import { BadRequestException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  DATABASE_TEMPLATES,
  type DatabaseTemplate,
} from '../../common/database/database-catalog';

const IMAGE_TAG = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;

export interface GeneratedEnvVar {
  key: string;
  value: string;
  isSecret: boolean;
}

export interface GeneratedDatabase {
  image: string;
  tag: string;
  containerPort: number;
  templateKind: string;
  volumeName: string;
  volumePath: string;
  env: GeneratedEnvVar[];
  command: string[];
  targetKind: 'database' | 'bucket';
}

export class DatabaseTemplateFactory {
  static isDatabase(kind: string): boolean {
    return Boolean(DATABASE_TEMPLATES[kind]);
  }

  static build(
    kind: string,
    serviceName: string,
    overrides?: { username?: string; password?: string; tag?: string },
  ): GeneratedDatabase {
    const template = DATABASE_TEMPLATES[kind];
    if (!template) {
      throw new BadRequestException(`Unknown database template "${kind}"`);
    }

    const tag =
      overrides?.tag === undefined
        ? template.defaultTag
        : this.validTag(overrides.tag);
    const dbName = this.sanitize(serviceName);
    // Defaults to the sanitized service name rather than a fixed constant so
    // that services sharing an SFTPGo gateway (buckets) don't collide on
    // username when nobody sets a custom one.
    const username = overrides?.username?.trim() || dbName;
    const password = overrides?.password?.trim() || this.secret();
    const env: GeneratedEnvVar[] = [];

    if (template.usernameEnv) {
      env.push({ key: template.usernameEnv, value: username, isSecret: false });
    }
    if (template.passwordEnv) {
      env.push({ key: template.passwordEnv, value: password, isSecret: true });
    }
    if (template.databaseEnv) {
      env.push({ key: template.databaseEnv, value: dbName, isSecret: false });
    }
    if (template.rootPasswordEnv) {
      env.push({
        key: template.rootPasswordEnv,
        value: this.secret(),
        isSecret: true,
      });
    }

    return {
      image: template.image,
      tag,
      containerPort: template.port,
      templateKind: template.kind,
      volumeName: `${dbName}-data`,
      volumePath: this.volumePathFor(template, tag),
      env,
      command: template.command ?? [],
      targetKind: template.targetKind ?? 'database',
    };
  }

  static resolve(kind: string): DatabaseTemplate | undefined {
    return DATABASE_TEMPLATES[kind];
  }

  /**
   * Postgres 18 moved PGDATA to /var/lib/postgresql/<major>/docker and declares
   * /var/lib/postgresql as the volume. Mounting the old .../data path would leave
   * the cluster on an anonymous volume that vanishes on the next redeploy.
   */
  private static volumePathFor(
    template: DatabaseTemplate,
    tag: string,
  ): string {
    if (template.kind !== 'postgres') return template.volumePath;
    const major = Number.parseInt(tag, 10);
    return Number.isInteger(major) && major >= 18
      ? '/var/lib/postgresql'
      : template.volumePath;
  }

  private static validTag(tag: string): string {
    const trimmed = tag.trim();
    if (!IMAGE_TAG.test(trimmed)) {
      throw new BadRequestException(`"${tag}" is not a valid image tag`);
    }
    return trimmed;
  }

  private static secret(): string {
    return randomBytes(18).toString('hex');
  }

  private static sanitize(name: string): string {
    const cleaned = name
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^_+/, '');
    return cleaned || 'berth_db';
  }
}
