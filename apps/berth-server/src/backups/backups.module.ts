import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module';
import { AgentGatewayModule } from '../agent-gateway/agent-gateway.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { BackupSettingsController } from './controllers/backup-settings.controller';
import { BackupsController } from './controllers/backups.controller';
import { DataBrowserController } from './controllers/data-browser.controller';
import { BackupConfigRepository } from './repositories/backup-config.repository';
import { BackupRepository } from './repositories/backup.repository';
import { BackupPlanService } from './services/backup-plan.service';
import { BackupSettingsService } from './services/backup-settings.service';
import { BackupSyncService } from './services/backup-sync.service';
import { BackupsService } from './services/backups.service';
import { DataBrowserService } from './services/data-browser.service';

@Module({
  imports: [AgentGatewayModule, ActivityModule, NotificationsModule],
  controllers: [BackupsController, BackupSettingsController, DataBrowserController],
  providers: [
    BackupPlanService,
    BackupSettingsService,
    BackupSyncService,
    BackupsService,
    DataBrowserService,
    BackupConfigRepository,
    BackupRepository,
  ],
})
export class BackupsModule {}
