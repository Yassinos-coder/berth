import { BadRequestException } from '@nestjs/common';
import { CONFIG_FILE_NAME } from '@berth/config';

export class ConfigPathValidator {
  /** Where to look for berth.json: the service root directory first, then the repo root. */
  static candidates(rootDirectory: string | undefined | null): string[] {
    const root = rootDirectory?.trim().replace(/^\/+|\/+$/g, '');
    return root ? [`${root}/${CONFIG_FILE_NAME}`, CONFIG_FILE_NAME] : [CONFIG_FILE_NAME];
  }

  /** A config path inside the repository, used in a GitHub contents URL. */
  static normalize(path: string): string {
    const trimmed = path.trim().replace(/^\/+/, '');
    if (
      trimmed.length === 0 ||
      trimmed.length > 512 ||
      trimmed.includes('\\') ||
      trimmed.split('/').some((segment) => segment === '..' || segment === '') ||
      !trimmed.endsWith('.json')
    ) {
      throw new BadRequestException('The config path must be a .json file inside the repository');
    }
    return trimmed;
  }
}
