import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { JobsService } from './jobs/jobs.service';

async function bootstrapWorker() {
  const application = await NestFactory.createApplicationContext(AppModule, {
    bufferLogs: true,
  });
  const jobs = application.get(JobsService);
  const config = application.get(ConfigService);
  const logger = new Logger('Phase2Worker');
  const interval = config.get<number>('WORKER_POLL_INTERVAL_MS', 5000);
  const retentionInterval = config.get<number>(
    'RETENTION_INTERVAL_MS',
    3_600_000,
  );
  let nextRetentionAt = 0;
  let stopping = false;

  const stop = async () => {
    stopping = true;
    await application.close();
  };
  process.once('SIGTERM', () => void stop());
  process.once('SIGINT', () => void stop());

  while (!stopping) {
    try {
      await jobs.processDueRecordingJobs();
      await jobs.sweepStuckRecordingJobs();
      await jobs.sweepStuckScreenshots();
      await jobs.sweepExpiredInvitations();
      await jobs.sweepStuckCalls();
      await jobs.processDevicePresence();
      await jobs.processOrganizationPurges();
      if (Date.now() >= nextRetentionAt) {
        await jobs.processRetention();
        nextRetentionAt = Date.now() + retentionInterval;
      }
    } catch (error) {
      logger.error(
        error instanceof Error ? error.message : 'Worker iteration failed',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

void bootstrapWorker();
