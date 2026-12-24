/** Mirrors what the panel accepts: which template databases take settings and startup scripts. */
export const SETTINGS_KINDS = new Set(['postgres', 'timescaledb', 'mysql', 'mariadb', 'mongo', 'redis', 'valkey', 'keydb']);
export const SCRIPT_KINDS = new Set(['postgres', 'timescaledb', 'mysql', 'mariadb', 'mongo']);

export interface StartupScript {
  name: string;
  content: string;
}

export const settingLines = (text: string) => text.split('\n').filter((line) => line.trim());
