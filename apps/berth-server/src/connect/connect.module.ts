import { Module } from '@nestjs/common';
import { ApiTokensModule } from '../api-tokens/api-tokens.module';
import { ConnectController } from './controllers/connect.controller';
import { ConnectService } from './services/connect.service';
import { ConnectRequestRepository } from './repositories/connect-request.repository';

@Module({
  imports: [ApiTokensModule],
  controllers: [ConnectController],
  providers: [ConnectService, ConnectRequestRepository],
})
export class ConnectModule {}
