import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { ShieldAdmin } from 'nestjs-shield';
import { SKIP_CSRF_KEY } from '../decorators/skip-csrf.decorator';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CLIENT_HEADER = 'x-berth-client';
const SHIELD_ADMIN_HEADER = 'x-shield-admin';

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;

    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return true;

    // The shield dashboard has its own login and sends its own CSRF header.
    const target = { url: request.url, originalUrl: request.originalUrl, headers: request.headers };
    if (ShieldAdmin.isAdminRequest(target) && request.headers[SHIELD_ADMIN_HEADER]) return true;

    if (!request.headers[CLIENT_HEADER]) {
      throw new ForbiddenException('Missing client header');
    }
    return true;
  }
}
