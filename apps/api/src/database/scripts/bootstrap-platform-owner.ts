import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';
import { PlatformUsersService } from '../../platform/platform-users.service';

async function bootstrap() {
  const application = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });
  try {
    const result = await application.get(PlatformUsersService).bootstrapOwner();
    process.stdout.write(
      `${result.created ? 'Created' : 'Verified'} platform owner ${result.email}.\n`,
    );
  } finally {
    await application.close();
  }
}

void bootstrap().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'Platform bootstrap failed'}\n`,
  );
  process.exitCode = 1;
});
