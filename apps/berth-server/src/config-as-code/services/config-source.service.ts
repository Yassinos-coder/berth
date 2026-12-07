import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { GithubAppService } from '../../github-app/github-app.service';
import { ConfigPathValidator } from '../validators/config-path.validator';
import { ConfigDetectionMapper } from '../mappers/config-detection.mapper';
import type { ConfigDetectionDto } from '../interfaces';

/** Reads berth.json from GitHub through the org's GitHub App installation. */
@Injectable()
export class ConfigSourceService {
  constructor(
    @Inject(forwardRef(() => GithubAppService))
    private readonly github: GithubAppService,
  ) {}

  /** Looks for berth.json at the branch head: in the root directory first, then at the repo root. */
  async detect(orgId: string, repo: string, branch: string, rootDirectory?: string): Promise<ConfigDetectionDto> {
    const sha = await this.headSha(orgId, repo, branch);
    const candidates = ConfigPathValidator.candidates(rootDirectory);
    for (const path of candidates) {
      const text = await this.github.readFile(orgId, repo, sha ?? branch, path);
      if (text !== null) return ConfigDetectionMapper.fromText(path, sha ?? undefined, text);
    }
    return ConfigDetectionMapper.notFound(candidates[0]);
  }

  async headSha(orgId: string, repo: string, branch: string): Promise<string | null> {
    const head = await this.github.branchHead(orgId, repo, branch);
    return head?.sha ?? null;
  }

  read(orgId: string, repo: string, ref: string, path: string): Promise<string | null> {
    return this.github.readFile(orgId, repo, ref, ConfigPathValidator.normalize(path));
  }
}
