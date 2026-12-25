import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { AnswerRequirementDto, RequirementDto } from '../dtos/requirements.dto.js';
import { RequirementsService } from '../services/requirements.service.js';

const Id = () => Param('id', ParseUUIDPipe);

/** What my business wants to buy. */
@Controller('b2b/requirements')
export class RequirementsController {
  constructor(private readonly requirements: RequirementsService) {}
  @Get() mine(@CurrentUser() me: AuthUser, @Query() p: PageDto) { return this.requirements.mine(me.id, p); }
  @Post() publish(@CurrentUser() me: AuthUser, @Body() dto: RequirementDto) { return this.requirements.publish(me.id, dto); }
  @Get(':id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.requirements.one(me.id, id); }
  @Post(':id/close') @HttpCode(200) close(@CurrentUser() me: AuthUser, @Id() id: string) { return this.requirements.close(me.id, id); }
}
/** What other businesses want, that my business could supply. */
@Controller('b2b/opportunities')
export class OpportunitiesController {
  constructor(private readonly requirements: RequirementsService) {}
  @Get() list(@CurrentUser() me: AuthUser, @Query() p: PageDto) { return this.requirements.opportunities(me.id, p); }
  @Post(':id/chat') @HttpCode(200) chat(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: AnswerRequirementDto) { return this.requirements.startChat(me.id, id, dto?.text); }
  @Post(':id/not-interested') @HttpCode(204) no(@CurrentUser() me: AuthUser, @Id() id: string) { return this.requirements.notInterested(me.id, id); }
}
