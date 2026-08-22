import { Controller, Get } from '@nestjs/common';
import { PlatformEndpoint } from './platform-auth.decorator';
import { PlatformOperationsService } from './platform-operations.service';
import { RequirePlatformPermissions } from './platform-permissions.decorator';

@Controller('platform')
@PlatformEndpoint()
export class PlatformOperationsController {
  constructor(private readonly operationsService: PlatformOperationsService) {}

  @Get('metrics')
  @RequirePlatformPermissions('platform.metrics.read')
  metrics() {
    return this.operationsService.metrics();
  }

  @Get('operations')
  @RequirePlatformPermissions('platform.metrics.read')
  operations() {
    return this.operationsService.operations();
  }
}
