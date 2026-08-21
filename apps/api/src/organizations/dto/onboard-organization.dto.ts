import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class OnboardOrganizationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @IsString()
  @Matches(/^[a-z0-9-]+$/)
  @MaxLength(80)
  slug!: string;

  @IsEmail()
  adminEmail!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  adminFirstName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  adminLastName!: string;

  @IsString()
  @MinLength(12)
  adminPassword!: string;
}
