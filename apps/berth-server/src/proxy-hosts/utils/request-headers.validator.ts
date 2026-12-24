const HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/;
const HEADER_VALUE = /^[\x21-\x7e]([\x20-\x7e]*[\x21-\x7e])?$/;
const MAX_HEADERS = 10;
// Caddy and the connection itself own these; overriding them breaks routing.
const RESERVED = new Set(['host', 'connection', 'upgrade', 'content-length', 'transfer-encoding']);

/** Validates the headers a proxy host adds to every request it forwards. */
export class RequestHeadersValidator {
  /** Returns a message for the first problem, or null when the headers are fine. */
  static problem(headers: unknown): string | null {
    if (headers === null || typeof headers !== 'object' || Array.isArray(headers)) {
      return 'Request headers must be an object of name to value';
    }
    const entries = Object.entries(headers);
    if (entries.length > MAX_HEADERS) return `At most ${MAX_HEADERS} request headers`;
    for (const [name, value] of entries) {
      if (!HEADER_NAME.test(name)) return `Invalid header name "${name}"`;
      if (RESERVED.has(name.toLowerCase())) return `Header "${name}" cannot be set`;
      // Braces are Caddy placeholders, which can read the proxy's own files and environment.
      if (typeof value !== 'string' || value.length > 512 || !HEADER_VALUE.test(value) || /[{}]/.test(value)) {
        return `Invalid value for header "${name}"`;
      }
    }
    return null;
  }
}
