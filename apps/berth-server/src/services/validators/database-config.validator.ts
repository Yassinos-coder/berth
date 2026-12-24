import { BadRequestException } from '@nestjs/common';
import { DatabaseSettingsUtil } from '../../common/database/database-settings.util';
import type { InitScript } from '../interfaces';

const SETTING = /^[A-Za-z][A-Za-z0-9_.-]{0,99}=[^\x00-\x1f\x7f]{0,1000}$/;
const SCRIPT_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\.(sql|sh|js)$/;
/** Settings Berth manages itself: changing them would lock it out or lose the data volume. */
const RESERVED = new Set([
  'requirepass',
  'dir',
  'dbfilename',
  'appendfilename',
  'appenddirname',
  'data_directory',
  'config_file',
  'datadir',
  'dbpath',
  'port',
]);
const MAX_SETTINGS = 50;
const MAX_SCRIPTS = 10;
const MAX_SCRIPT_BYTES = 64 * 1024;

export class DatabaseConfigValidator {
  /** Blank lines and `#` comments are dropped. */
  static settings(kind: string | null, lines: string[]): string[] {
    const settings = lines.map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
    if (settings.length === 0) return [];
    if (!DatabaseSettingsUtil.takesSettings(kind)) {
      throw new BadRequestException('This service does not take database server settings');
    }
    if (settings.length > MAX_SETTINGS) throw new BadRequestException(`At most ${MAX_SETTINGS} settings`);
    return settings.map((line) => {
      const [name, ...rest] = line.split('=');
      const setting = `${name.trim()}=${rest.join('=').trim()}`;
      if (rest.length === 0 || !SETTING.test(setting)) {
        throw new BadRequestException(`"${line}" is not a name=value setting`);
      }
      if (RESERVED.has(name.trim().toLowerCase().replaceAll('-', '_'))) {
        throw new BadRequestException(`"${name.trim()}" is managed by Berth and cannot be set`);
      }
      return setting;
    });
  }

  static scripts(kind: string | null, scripts: InitScript[]): InitScript[] {
    if (scripts.length === 0) return [];
    if (!DatabaseSettingsUtil.takesScripts(kind)) {
      throw new BadRequestException('This database does not run startup scripts');
    }
    if (scripts.length > MAX_SCRIPTS) throw new BadRequestException(`At most ${MAX_SCRIPTS} startup scripts`);
    const names = new Set<string>();
    return scripts.map(({ name, content }) => {
      if (!SCRIPT_NAME.test(name)) {
        throw new BadRequestException(`"${name}" must be a plain file name ending in .sql, .sh or .js`);
      }
      if (names.has(name)) throw new BadRequestException(`Two scripts are called "${name}"`);
      names.add(name);
      if (Buffer.byteLength(content) > MAX_SCRIPT_BYTES) throw new BadRequestException(`"${name}" is over 64 KB`);
      // A shell script with Windows line endings fails on its first line.
      return { name, content: content.replaceAll('\r\n', '\n') };
    });
  }
}
