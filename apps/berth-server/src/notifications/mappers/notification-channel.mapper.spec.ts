import { describe, expect, it } from 'vitest';
import { NotificationChannelMapper } from './notification-channel.mapper';

const channel = {
  id: 'c1',
  orgId: 'o1',
  name: 'ops',
  kind: 'slack',
  enabled: true,
  webhookUrl: 'https://hooks.slack.com/services/T0/B0/secretpart',
  createdAt: new Date(),
};

describe('NotificationChannelMapper', () => {
  // A webhook URL is a credential: whoever holds it can post as Berth.
  it('shows only the host to someone who cannot manage channels', () => {
    expect(NotificationChannelMapper.toDto(channel as never, false).webhookUrl).toBe('https://hooks.slack.com/***');
  });

  it('shows the whole URL to an admin', () => {
    expect(NotificationChannelMapper.toDto(channel as never, true).webhookUrl).toBe(channel.webhookUrl);
  });
});
