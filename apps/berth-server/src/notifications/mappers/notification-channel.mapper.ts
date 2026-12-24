import { NotificationChannel } from '@prisma/client';
import type { NotificationChannelDto } from '../interfaces';

export class NotificationChannelMapper {
  /** A webhook URL is a credential, so only a channel manager sees it whole. */
  static toDto(channel: NotificationChannel, canManage: boolean): NotificationChannelDto {
    return {
      id: channel.id,
      name: channel.name,
      kind: channel.kind,
      enabled: channel.enabled,
      webhookUrl: NotificationChannelMapper.webhookUrl(channel.webhookUrl, canManage),
      smtpHost: channel.smtpHost ?? undefined,
      smtpPort: channel.smtpPort ?? undefined,
      smtpUser: channel.smtpUser ?? undefined,
      emailFrom: channel.emailFrom ?? undefined,
      emailTo: channel.emailTo ?? undefined,
      createdAt: channel.createdAt.toISOString(),
    };
  }

  private static webhookUrl(url: string | null, canManage: boolean): string | undefined {
    if (!url) return undefined;
    if (canManage) return url;
    return URL.canParse(url) ? `${new URL(url).origin}/***` : '***';
  }
}
