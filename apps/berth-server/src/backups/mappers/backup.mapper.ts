import type { Backup, BackupDestination, BackupPolicy } from '@prisma/client';
import type { BackupCopy, BackupEngine, BackupFormat, BackupTrigger } from '@berth/protocol';
import { SshKeyUtil } from '../utils/ssh-key.util';
import type { BackupDestinationDto, BackupDto, BackupPolicyDto } from '../interfaces';

export class BackupMapper {
  static toDto(backup: Backup, destinationNames: Map<string, string>): BackupDto {
    const copies = (backup.copies as unknown as BackupCopy[] | null) ?? [];
    return {
      id: backup.id,
      subject: backup.subject,
      serviceId: backup.serviceId,
      serviceName: backup.serviceName,
      serverId: backup.serverId,
      engine: backup.engine as BackupEngine,
      format: backup.format as BackupFormat,
      trigger: backup.trigger as BackupTrigger,
      status: backup.status,
      verified: backup.verified,
      sizeBytes: Number(backup.sizeBytes),
      sha256: backup.sha256 ?? undefined,
      error: backup.errorMessage ?? undefined,
      copies: copies.map((copy) => ({
        ...copy,
        destinationName: destinationNames.get(copy.destinationId) ?? 'removed destination',
      })),
      fileName: backup.fileName,
      startedAt: backup.startedAt.toISOString(),
      finishedAt: backup.finishedAt?.toISOString(),
    };
  }

  static destination(destination: BackupDestination): BackupDestinationDto {
    return {
      id: destination.id,
      name: destination.name,
      kind: destination.kind as 'sftp' | 's3',
      host: destination.host,
      port: destination.port,
      username: destination.username,
      path: destination.path,
      publicKey: destination.publicKey,
      hostFingerprint: SshKeyUtil.fingerprint(destination.hostKey),
      endpoint: destination.endpoint,
      bucket: destination.bucket,
      accessKeyId: destination.accessKeyId,
      testedAt: destination.testedAt?.toISOString(),
      testError: destination.testError ?? undefined,
    };
  }

  static policy(policy: BackupPolicy): BackupPolicyDto {
    return {
      engine: policy.engine as BackupEngine,
      port: policy.port,
      every: policy.every as BackupPolicyDto['every'],
      hour: policy.hour,
      minute: policy.minute,
      weekday: policy.weekday,
      keepDaily: policy.keepDaily,
      keepWeekly: policy.keepWeekly,
      keepMonthly: policy.keepMonthly,
      verify: policy.verify,
      continuous: policy.continuous,
      destinationIds: policy.destinationIds,
    };
  }
}
