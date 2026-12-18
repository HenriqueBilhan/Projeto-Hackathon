import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional } from 'class-validator';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators/auth.decorators';
import type { AuthUser } from '../../common/types';
import { AccessRequestsService } from './access-requests.service';
import { CreateAccessRequestDto, ReviewRequestDto } from './access-requests.dto';

class RequestQueryDto { @IsOptional() @IsIn(['Pendente', 'Aprovada', 'Negada']) status?: string; }

@ApiTags('Solicitações de acesso profissional')
@Controller('professional-requests')
export class AccessRequestsController {
  constructor(private readonly svc: AccessRequestsService) {}

  @Public() @Get('options') @ApiOperation({ summary: 'Unidades, cargos e especialidades para o formulário público' })
  options() { return this.svc.options(); }

  @Public() @Post() @Throttle({ default: { limit: 5, ttl: 60000 } }) @ApiOperation({ summary: 'Profissional solicita acesso (aguarda aprovação do gestor)' })
  create(@Body() dto: CreateAccessRequestDto) { return this.svc.create(dto); }

  @Get() @ApiBearerAuth() @RequirePermissions('professionals:manage') @ApiOperation({ summary: 'Lista solicitações (gestor)' })
  list(@Query() q: RequestQueryDto) { return this.svc.list(q.status); }

  @Post(':id/approve') @ApiBearerAuth() @RequirePermissions('professionals:manage') @ApiOperation({ summary: 'Aprova: cria o profissional e a conta de acesso' })
  approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.svc.approve(u, id); }

  @Post(':id/deny') @ApiBearerAuth() @RequirePermissions('professionals:manage') @ApiOperation({ summary: 'Nega a solicitação' })
  deny(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewRequestDto) { return this.svc.deny(u, id, dto); }
}
