import { ConfigService } from '@nestjs/config';
import { AssetStatus, RecordingJobStatus } from '../database/entities';
import { JobsService } from './jobs.service';

describe('JobsService recording recovery', () => {
  function createService(stuck: unknown[]) {
    const saved: unknown[] = [];
    const dataSource = {
      transaction: jest.fn((work: (manager: unknown) => unknown) =>
        Promise.resolve(
          work({
            getRepository: () => ({
              save: jest.fn((value: unknown) => {
                saved.push(value);
                return Promise.resolve(value);
              }),
            }),
          }),
        ),
      ),
    };
    const jobs = { find: jest.fn().mockResolvedValue(stuck) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const config = new ConfigService({ RECORDING_MAX_ATTEMPTS: 8 });
    const service = new JobsService(
      dataSource as never,
      jobs as never,
      {} as never,
      {} as never,
      {} as never,
      audit as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      config,
    );
    return { service, jobs, audit, saved };
  }

  it('marks stale starting or recording jobs and their assets failed', async () => {
    const asset = { id: 'asset-1', status: AssetStatus.Pending, metadata: {} };
    const job = {
      id: 'job-1',
      organizationId: 'org-1',
      callId: 'call-1',
      assetId: asset.id,
      asset,
      egressId: 'egress-1',
      status: RecordingJobStatus.Recording,
      attempts: 0,
      nextAttemptAt: new Date(),
      lastError: null,
    };
    const { service, audit, saved } = createService([job]);

    await expect(
      service.sweepStuckRecordingJobs(new Date('2026-08-21T12:00:00Z')),
    ).resolves.toEqual({ failed: 1 });
    expect(job.status).toBe(RecordingJobStatus.Failed);
    expect(job.attempts).toBe(1);
    expect(job.nextAttemptAt).toBeNull();
    expect(asset.status).toBe(AssetStatus.Failed);
    expect(asset.metadata).toMatchObject({
      ingestionState: 'failed',
      failureCode: 'provider_operation_failed',
      attempts: 1,
    });
    expect(saved).toEqual(expect.arrayContaining([job, asset]));
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'asset.recording.failed' }),
    );
  });

  it('leaves fresh recording jobs untouched', async () => {
    const { service, jobs, audit, saved } = createService([]);
    await expect(service.sweepStuckRecordingJobs()).resolves.toEqual({
      failed: 0,
    });
    expect(jobs.find).toHaveBeenCalled();
    expect(saved).toHaveLength(0);
    expect(audit.record).not.toHaveBeenCalled();
  });
});
