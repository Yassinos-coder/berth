import { BadRequestException } from '@nestjs/common';

export class PanelHttpsProofValidator {
  static validateChallenge(challenge: string): void {
    if (typeof challenge !== 'string' || !/^[a-f0-9]{64}$/.test(challenge)) {
      throw new BadRequestException('Invalid challenge');
    }
  }
}
