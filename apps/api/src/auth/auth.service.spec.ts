import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { Repository } from 'typeorm';
import type { AuditService } from '../audit/audit.service';
import type { Organization, RefreshSession, User } from '../database/entities';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  it('uses the workspace and email together and returns one generic failure', async () => {
    const users = {} as Repository<User>;
    const organizations = {
      findOne: jest.fn().mockResolvedValue(null),
    } as unknown as Repository<Organization>;
    const sessions = {} as Repository<RefreshSession>;
    const service = new AuthService(
      users,
      organizations,
      sessions,
      {} as JwtService,
      {} as ConfigService,
      {} as AuditService,
    );

    await expect(
      service.login(
        {
          organizationSlug: 'unknown',
          email: 'person@example.com',
          password: 'not-the-password',
        },
        {},
      ),
    ).rejects.toEqual(
      new UnauthorizedException('Email, password, or workspace is incorrect'),
    );
  });
});
