import {
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsUUID,
  Min,
} from 'class-validator';
import { ControlAction } from '../../database/entities';

export class RequestControlGrantDto {
  @IsUUID()
  deviceId!: string;

  @IsArray()
  @IsEnum(ControlAction, { each: true })
  actions!: ControlAction[];
}

export class GrantControlDto {
  @IsArray()
  @IsEnum(ControlAction, { each: true })
  actions!: ControlAction[];
}

export class IssueControlActionDto {
  @IsEnum(ControlAction)
  action!: ControlAction;

  @IsOptional()
  @IsObject()
  args: Record<string, unknown> = {};
}

export class ConfirmControlActionDto {
  @IsInt()
  @Min(1)
  seq!: number;

  @IsEnum(ControlAction)
  action!: ControlAction;

  @IsOptional()
  @IsObject()
  args: Record<string, unknown> = {};

  @IsOptional()
  @IsObject()
  result: Record<string, unknown> = {};
}
