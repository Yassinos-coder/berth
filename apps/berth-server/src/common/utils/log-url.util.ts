const TOKEN_PATH = /(\/auth\/(?:invite|reset-password)\/)[^/?]+/;
const SECRET_QUERY = /([?&](?:code|state|token|bootstrap)=)[^&]+/g;

/** Keeps single-use links and OAuth codes out of the request log. */
export class LogUrlUtil {
  static redact(url: string): string {
    return url.replace(TOKEN_PATH, '$1***').replace(SECRET_QUERY, '$1***');
  }
}
