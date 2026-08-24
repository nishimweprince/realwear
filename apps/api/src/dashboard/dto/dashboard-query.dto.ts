import { IsIn, IsOptional, IsTimeZone } from 'class-validator';

export class DashboardQueryDto {
  @IsOptional()
  @IsIn(['7d', '30d', '90d'])
  range: '7d' | '30d' | '90d' = '30d';

  @IsOptional()
  @IsTimeZone()
  timezone?: string;
}
