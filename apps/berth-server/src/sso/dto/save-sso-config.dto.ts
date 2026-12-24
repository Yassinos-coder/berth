import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsNotEmpty, IsOptional, IsString, IsUrl, Matches, MaxLength } from 'class-validator';

export class SaveSsoConfigDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;

  @IsUrl({ protocols: ['https', 'http'], require_protocol: true, require_tld: false })
  @MaxLength(300)
  issuer!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  clientId!: string;

  /** Omitted to keep the stored secret. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  clientSecret?: string;

  @IsBoolean()
  enabled!: boolean;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  roleClaim!: string;

  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  adminValues!: string[];

  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  deployerValues!: string[];

  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  viewerValues!: string[];

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @Matches(/^[a-z0-9.-]+\.[a-z]{2,}$/i, { each: true, message: 'each allowed domain must look like example.com' })
  allowedDomains!: string[];

  @IsBoolean()
  autoProvision!: boolean;
}
