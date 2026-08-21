import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { CallsService } from '../calls/calls.service';
import { Public } from '../common/decorators/public.decorator';

@Controller('media')
export class MediaWebhookController {
  constructor(private readonly calls: CallsService) {}

  @Post('webhooks')
  @Public()
  @HttpCode(200)
  webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('authorization') authorization?: string,
  ) {
    if (!request.rawBody) {
      throw new BadRequestException('Raw webhook body is required');
    }
    return this.calls.processWebhook(request.rawBody, authorization);
  }
}
