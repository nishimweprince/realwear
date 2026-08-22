import { IsOptional, IsString, IsUUID } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto';

export class PlatformAuditQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID()
  platformUserId?: string;

  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @IsOptional()
  @IsString()
  action?: string;

  @IsOptional()
  @IsString()
  targetType?: string;
}
