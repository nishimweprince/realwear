import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [OrganizationsModule, MessagingModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
