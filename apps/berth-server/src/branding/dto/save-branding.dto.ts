import { IsOptional, IsString, MaxLength } from 'class-validator';

// Together the two images must fit the 100 kB JSON body limit.
export const LOGO_MAX_LENGTH = 60_000;
export const FAVICON_MAX_LENGTH = 24_000;

/** The whole branding: a field left out or null goes back to the default. */
export class SaveBrandingDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  name?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  pageTitle?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(LOGO_MAX_LENGTH)
  logo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(FAVICON_MAX_LENGTH)
  favicon?: string | null;
}
