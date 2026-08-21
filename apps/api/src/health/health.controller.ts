import { Controller, Get } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Public } from '../common/decorators/public.decorator';

@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Get('live')
  @Public()
  live() {
    return { status: 'ok', service: 'consultation-api' };
  }

  @Get('ready')
  @Public()
  async ready() {
    await this.dataSource.query('SELECT 1');
    return { status: 'ready', database: 'connected' };
  }
}
