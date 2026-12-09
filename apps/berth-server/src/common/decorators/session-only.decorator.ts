import { SetMetadata } from '@nestjs/common';

export const SESSION_ONLY_KEY = 'sessionOnly';

/** Endpoints that API tokens must never reach: a token must not mint, list or widen credentials. */
export const SessionOnly = () => SetMetadata(SESSION_ONLY_KEY, true);
