import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateStatusPageDto {
  @IsString() @MinLength(1) @MaxLength(80) title!: string;
  @IsString() @MinLength(1) @MaxLength(80) slug!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsString() @MaxLength(253) domain?: string;
  @IsOptional() @IsBoolean() published?: boolean;
  @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsString({ each: true }) serviceIds!: string[];
  @IsOptional() @IsObject() serviceNames?: Record<string, unknown>;
}
