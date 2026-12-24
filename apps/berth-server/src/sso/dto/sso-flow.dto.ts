import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SsoStartDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  issuer?: string;
}

export class SsoCallbackDto {
  /** The query string the provider redirected back with. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  query!: string;
}

export class SsoLogoutDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(8192)
  logout_token!: string;
}
