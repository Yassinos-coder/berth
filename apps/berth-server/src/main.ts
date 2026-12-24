import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { clientIpMiddleware } from './common/middleware/client-ip.middleware';
import { ProxyAddressCache } from './common/utils/proxy-address-cache';
import { httpLoggerMiddleware } from './common/middleware/http-logger.middleware';

function assertProductionSecrets(): void {
  if (process.env.NODE_ENV !== 'production') return;
  const weak = (value?: string) => !value || value.includes('dev-only');
  if (weak(process.env.JWT_SECRET) || weak(process.env.BERTH_MASTER_KEY)) {
    throw new Error(
      'Refusing to start: JWT_SECRET and BERTH_MASTER_KEY must be set to strong values in production',
    );
  }
}

async function bootstrap(): Promise<void> {
  assertProductionSecrets();

  const app = await NestFactory.create(AppModule, { cors: false, rawBody: true });
  const corsOrigin = process.env.BERTH_CORS_ORIGIN ?? 'http://localhost:3000';

  const config = app.get(ConfigService);

  app.use(
    clientIpMiddleware(
      new ProxyAddressCache(config.get<string>('uiProxyHost') ?? ''),
      new ProxyAddressCache(config.get<string>('edgeProxyHost') ?? ''),
    ),
  );
  app.use(helmet());
  app.use(cookieParser());
  app.use(httpLoggerMiddleware);
  app.enableCors({ origin: corsOrigin, credentials: true });
  (app.getHttpAdapter().getInstance() as { disable: (k: string) => void }).disable(
    'x-powered-by',
  );

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  const port = Number(process.env.BERTH_HTTP_PORT ?? 4000);
  await app.listen(port);
  // Uploading a large backup takes longer than Node's five-minute default for one request.
  (app.getHttpServer() as { requestTimeout: number }).requestTimeout = 6 * 60 * 60_000;
  new Logger('Bootstrap').log(
    `berth-server listening on http://localhost:${port}/api`,
  );
}

void bootstrap();
