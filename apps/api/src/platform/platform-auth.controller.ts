import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { durationToMilliseconds } from '../auth/duration';
import {
  AcceptPlatformInvitationDto,
  PlatformChangePasswordDto,
  PlatformChallengeDto,
  PlatformInvitationTokenDto,
  PlatformLoginDto,
  PlatformMfaVerifyDto,
  PlatformResetMfaDto,
} from './dto/platform-auth.dto';
import {
  CurrentPlatformUser,
  PlatformEndpoint,
} from './platform-auth.decorator';
import { PlatformAuthRateLimiter } from './platform-auth-rate-limiter';
import { PlatformAuthService } from './platform-auth.service';
import type { AuthenticatedPlatformUser } from './platform-auth.types';

@Controller('platform/auth')
@PlatformEndpoint()
export class PlatformAuthController {
  constructor(
    private readonly auth: PlatformAuthService,
    private readonly limiter: PlatformAuthRateLimiter,
    private readonly config: ConfigService,
  ) {}

  @Post('login')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  async login(@Body() input: PlatformLoginDto, @Req() request: Request) {
    await this.limiter.consumePassword(input.email);
    return this.auth.login(input, this.metadata(request));
  }

  @Post('mfa/enrollment')
  @Public()
  @HttpCode(200)
  async enrollment(@Body() input: PlatformChallengeDto) {
    await this.limiter.consumeMfa(input.challengeToken);
    return this.auth.startEnrollment(input.challengeToken);
  }

  @Post('mfa/verify')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  async verify(
    @Body() input: PlatformMfaVerifyDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.limiter.consumeMfa(input.challengeToken);
    const result = await this.auth.verify(input, this.metadata(request));
    this.setRefreshCookie(response, result.refreshToken);
    return {
      accessToken: result.accessToken,
      user: result.user,
      recoveryCodes: result.recoveryCodes,
    };
  }

  @Post('refresh')
  @Public()
  @HttpCode(200)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.refresh(
      this.refreshToken(request),
      this.metadata(request),
    );
    this.setRefreshCookie(response, result.refreshToken);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Post('logout')
  @Public()
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(this.refreshToken(request));
    this.clearRefreshCookie(response);
  }

  @Get('me')
  me(@CurrentPlatformUser() user: AuthenticatedPlatformUser) {
    return user;
  }

  @Get('security')
  security(@CurrentPlatformUser() user: AuthenticatedPlatformUser) {
    return this.auth.getSecurityOverview(user);
  }

  @Post('password/change')
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async changePassword(
    @Body() input: PlatformChangePasswordDto,
    @CurrentPlatformUser() user: AuthenticatedPlatformUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.changePassword(user, input, this.metadata(request));
    this.clearRefreshCookie(response);
  }

  @Post('mfa/reset')
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async resetMfa(
    @Body() input: PlatformResetMfaDto,
    @CurrentPlatformUser() user: AuthenticatedPlatformUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.resetMfa(user, input, this.metadata(request));
    this.clearRefreshCookie(response);
  }

  @Get('sessions')
  sessions(
    @CurrentPlatformUser() user: AuthenticatedPlatformUser,
    @Req() request: Request,
  ) {
    return this.auth.listSessions(user, this.refreshToken(request));
  }

  @Delete('sessions/:id')
  async revokeSession(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPlatformUser() user: AuthenticatedPlatformUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.revokeSession(
      user,
      id,
      this.refreshToken(request),
    );
    if (result.currentSessionRevoked) this.clearRefreshCookie(response);
    return result;
  }

  @Post('sessions/revoke-all')
  @HttpCode(204)
  async revokeAllSessions(
    @CurrentPlatformUser() user: AuthenticatedPlatformUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.revokeAllSessions(user);
    this.clearRefreshCookie(response);
  }

  @Post('invitations/inspect')
  @Public()
  @HttpCode(200)
  inspectInvitation(@Body() input: PlatformInvitationTokenDto) {
    return this.auth.inspectInvitation(input.token);
  }

  @Post('invitations/accept')
  @Public()
  @HttpCode(200)
  acceptInvitation(@Body() input: AcceptPlatformInvitationDto) {
    return this.auth.acceptInvitation(input);
  }

  private metadata(request: Request) {
    return { ip: request.ip, userAgent: request.get('user-agent') };
  }

  private refreshToken(request: Request) {
    const cookies: unknown = request.cookies;
    if (!cookies || typeof cookies !== 'object') return undefined;
    const token = (cookies as Record<string, unknown>).platform_refresh_token;
    return typeof token === 'string' ? token : undefined;
  }

  private setRefreshCookie(response: Response, token: string) {
    response.cookie('platform_refresh_token', token, {
      httpOnly: true,
      secure: this.config.get<string>('NODE_ENV') === 'production',
      sameSite: 'strict',
      path: '/api/v1/platform/auth',
      maxAge: durationToMilliseconds(
        this.config.get<string>('PLATFORM_JWT_REFRESH_TTL', '24h'),
      ),
    });
  }

  private clearRefreshCookie(response: Response) {
    response.clearCookie('platform_refresh_token', {
      path: '/api/v1/platform/auth',
    });
  }
}
