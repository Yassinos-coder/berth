import { ArrayMaxSize, IsArray, IsString, MaxLength } from 'class-validator';

export class InitScriptDto {
  @IsString()
  @MaxLength(80)
  name!: string;

  @IsString()
  @MaxLength(70_000)
  content!: string;
}

export class ServerSettingsDto {
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(1200, { each: true })
  settings!: string[];
}
