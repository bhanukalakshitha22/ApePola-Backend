import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { sentBy } from '../../../common/files.js';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { HandleTicketDto, MessageDto, NewTicketDto, TicketFilterDto } from '../dtos/support.dto.js';
import { SupportService } from '../services/support.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/** For customers and sellers. */
@Controller('me/tickets')
export class MyTicketsController {
  constructor(private readonly support: SupportService) {}
  @Post() open(@CurrentUser() me: AuthUser, @Body() dto: NewTicketDto) { return this.support.open(me.id, dto, sentBy(me.id, dto.files)); }
  @Get() list(@CurrentUser() me: AuthUser, @Query() p: PageDto) { return this.support.mine(me.id, p); }
  @Get(':id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.support.one(me.id, id); }
  @Post(':id/messages') @HttpCode(200) write(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: MessageDto) { return this.support.write(me.id, id, dto, sentBy(me.id, dto.files)); }
  @Get(':id/files/:fileId') file(@CurrentUser() me: AuthUser, @Id() id: string, @Id('fileId') fileId: string) { return this.support.file(me.id, id, fileId); }
}
@RequireRoles('admin', 'support')
@Controller('admin/tickets')
export class AdminTicketsController {
  constructor(private readonly support: SupportService) {}
  @Get() list(@CurrentUser() me: AuthUser, @Query() f: TicketFilterDto) { return this.support.search(me.id, f); }
  /** Everyone who can handle a ticket. */
  @Get('officers') officers() { return this.support.officers(); }
  @Get(':id') one(@Id() id: string) { return this.support.forStaff(id); }
  @Patch(':id') handle(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: HandleTicketDto) { return this.support.handle(me.id, id, dto); }
  @Post(':id/messages') @HttpCode(200) reply(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: MessageDto) { return this.support.reply(me.id, id, dto, sentBy(me.id, dto.files)); }
  @Get(':id/files/:fileId') file(@Id() id: string, @Id('fileId') fileId: string) { return this.support.link(id, fileId); }
}
