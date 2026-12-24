const EXEC_PATH = /^\/api\/services\/([A-Za-z0-9_-]{1,40})\/exec$/;

export class ExecRequestValidator {
  /** The service a terminal upgrade asks for, or null. Takes any input without throwing. */
  static serviceId(url: string | undefined): string | null {
    return EXEC_PATH.exec(url?.split('?')[0] ?? '')?.[1] ?? null;
  }
}
