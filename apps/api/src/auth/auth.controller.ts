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
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthenticatedUser } from './auth.types';
import { AuthManagementService } from './auth-management.service';
import { AuthIdentityRateLimiter } from './auth-identity-rate-limiter';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import {
  AcceptInvitationDto,
  AuthActionTokenDto,
  AuthCompletionResponseDto,
  AuthSessionResponseDto,
  AuthTokenInspectionResponseDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  GenericRecoveryResponseDto,
  RevokeSessionResponseDto,
  ResetPasswordDto,
} from './dto/auth-management.dto';
import { durationToMilliseconds } from './duration';

@Controller('auth')
@ApiTags('Auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly management: AuthManagementService,
    private readonly identityRateLimiter: AuthIdentityRateLimiter,
    private readonly config: ConfigService,
  ) {}

  @Post('login')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign in to a tenant workspace' })
  async login(
    @Body() input: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.login(input, this.metadata(request));
    this.setRefreshCookie(response, result.refreshToken);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Post('refresh')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Rotate a refresh session' })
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
  @ApiOperation({ summary: 'Revoke the current refresh session' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(this.refreshToken(request));
    response.clearCookie('refresh_token', { path: '/api/v1/auth' });
  }

  @Get('me')
  @ApiOperation({ summary: 'Read the current tenant user' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Post('invitations/inspect')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Inspect a user invitation without consuming it' })
  @ApiOkResponse({ type: AuthTokenInspectionResponseDto })
  inspectInvitation(@Body() input: AuthActionTokenDto) {
    return this.management.inspectInvitation(input.token);
  }

  @Post('invitations/accept')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Accept an invitation and set the initial password',
  })
  @ApiOkResponse({ type: AuthCompletionResponseDto })
  @ApiConflictResponse({
    description: 'Invitation is expired, used, or revoked',
  })
  async acceptInvitation(
    @Body() input: AcceptInvitationDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.management.acceptInvitation(input);
    this.clearRefreshCookie(response);
    return result;
  }

  @Post('password/forgot')
  @Public()
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Request non-enumerating password recovery' })
  @ApiAcceptedResponse({ type: GenericRecoveryResponseDto })
  async forgotPassword(
    @Body() input: ForgotPasswordDto,
    @Req() request: Request,
  ) {
    await this.identityRateLimiter.consumePasswordRecovery(
      input.organizationSlug,
      input.email,
    );
    return this.management.forgotPassword(input, this.metadata(request));
  }

  @Post('password/reset/inspect')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Inspect a password reset without consuming it' })
  @ApiOkResponse({ type: AuthTokenInspectionResponseDto })
  inspectPasswordReset(@Body() input: AuthActionTokenDto) {
    return this.management.inspectPasswordReset(input.token);
  }

  @Post('password/reset')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Set a new password from a reset token' })
  @ApiOkResponse({ type: AuthCompletionResponseDto })
  @ApiConflictResponse({
    description: 'Password reset is expired, used, or revoked',
  })
  async resetPassword(
    @Body() input: ResetPasswordDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.management.resetPassword(input);
    this.clearRefreshCookie(response);
    return result;
  }

  @Post('password/change')
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Change the current user password' })
  @ApiNoContentResponse({
    description: 'Password changed; all sessions revoked',
  })
  @ApiUnauthorizedResponse({ description: 'Current password is incorrect' })
  async changePassword(
    @Body() input: ChangePasswordDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.management.changePassword(user, input, this.metadata(request));
    this.clearRefreshCookie(response);
  }

  @Get('sessions')
  @ApiOperation({ summary: 'List the current user refresh sessions' })
  @ApiOkResponse({ type: AuthSessionResponseDto, isArray: true })
  sessions(@CurrentUser() user: AuthenticatedUser, @Req() request: Request) {
    return this.management.listSessions(user, this.refreshToken(request));
  }

  @Delete('sessions/:id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke one current-user session' })
  @ApiOkResponse({ type: RevokeSessionResponseDto })
  async revokeSession(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.management.revokeSession(
      user,
      id,
      this.refreshToken(request),
    );
    if (result.currentSessionRevoked) this.clearRefreshCookie(response);
    return result;
  }

  @Post('sessions/revoke-all')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke every current-user session' })
  @ApiNoContentResponse({ description: 'All sessions revoked' })
  async revokeAllSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.management.revokeAllSessions(user);
    this.clearRefreshCookie(response);
  }

  private metadata(request: Request) {
    return { ip: request.ip, userAgent: request.get('user-agent') };
  }

  private refreshToken(request: Request): string | undefined {
    const cookies: unknown = request.cookies;
    if (!cookies || typeof cookies !== 'object') return undefined;
    const value = (cookies as Record<string, unknown>).refresh_token;
    return typeof value === 'string' ? value : undefined;
  }

  private setRefreshCookie(response: Response, token: string) {
    response.cookie('refresh_token', token, {
      httpOnly: true,
      secure: this.config.get<string>('NODE_ENV') === 'production',
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: durationToMilliseconds(
        this.config.get<string>('JWT_REFRESH_TTL', '7d'),
      ),
    });
  }

  private clearRefreshCookie(response: Response) {
    response.clearCookie('refresh_token', { path: '/api/v1/auth' });
  }
}
