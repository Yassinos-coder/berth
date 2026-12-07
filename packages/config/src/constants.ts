/** File name Berth looks for in a repository. */
export const CONFIG_FILE_NAME = 'berth.json';

/** Where the published JSON Schema lives, for editor autocomplete. */
export const CONFIG_SCHEMA_URL = 'https://yassinos-coder.github.io/berth/schema/v1.json';

/** Largest file Berth will read; a config is a few KB, so anything bigger is a mistake. */
export const CONFIG_MAX_BYTES = 256 * 1024;

/** Most services one file may declare, so one push cannot flood a server. */
export const CONFIG_MAX_SERVICES = 30;

/**
 * Matches `${{ service.VARIABLE }}`. Must stay identical to the panel's
 * reconcile-time resolver, which does the actual substitution.
 */
export const REFERENCE_PATTERN = /\$\{\{\s*([A-Za-z0-9_-]+)\.([A-Za-z0-9_]+)\s*\}\}/g;
