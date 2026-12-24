import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsObject, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { STATUS_LOCALES } from '../validators/status-locales';

// ValidateIf, not IsOptional: an explicit null must be rejected rather than reach the database.
const present = (_: unknown, value: unknown) => value !== undefined;

export class UpdateStatusPageDto {
  @ValidateIf(present) @IsString() @MinLength(1) @MaxLength(80) title?: string;
  @ValidateIf(present) @IsString() @MinLength(1) @MaxLength(80) slug?: string;
  @ValidateIf(present) @IsString() @MaxLength(500) description?: string;
  @ValidateIf(present) @IsString() @MaxLength(253) domain?: string;
  @ValidateIf(present) @IsBoolean() published?: boolean;
  @ValidateIf(present) @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsString({ each: true }) serviceIds?: string[];
  @ValidateIf(present) @IsObject() serviceNames?: Record<string, unknown>;
  @ValidateIf(present) @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(STATUS_LOCALES, { each: true }) locales?: string[];
}
