import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import type { SentFile } from '../../../common/files.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import { ConversationFilterDto, MessagePageDto, ReadDto, ReportDto, ReportFilterDto, SendMessageDto, StartChatDto } from '../dtos/chat.dto.js';
import { ChatService } from '../services/chat.service.js';
import { ReportsService } from '../services/reports.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

@Controller('b2b')
export class ChatController {
  constructor(private readonly chat: ChatService, private readonly reports: ReportsService) {}
  @Get('conversations') list(@CurrentUser() me: AuthUser, @Query() f: ConversationFilterDto) { return this.chat.list(me.id, f); }
  @Post('conversations') start(@CurrentUser() me: AuthUser, @Body() dto: StartChatDto) { return this.chat.start(me.id, dto); }
  @Get('conversations/:id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.chat.one(me.id, id); }
  @Get('conversations/:id/messages') messages(@CurrentUser() me: AuthUser, @Id() id: string, @Query() p: MessagePageDto) { return this.chat.messages(me.id, id, p); }
  /** JSON, or form data with up to 5 "files": images up to 5 MB and PDF up to 10 MB. */
  @Post('conversations/:id/messages') @UseInterceptors(FilesInterceptor('files', 5, { limits: { fileSize: 10 * 1024 * 1024 } }))
  send(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: SendMessageDto, @UploadedFiles() files?: SentFile[]) { return this.chat.send(me.id, id, dto, files); }
  @Post('conversations/:id/read') @HttpCode(204) read(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReadDto) { return this.chat.read(me.id, id, dto.seq); }
  @Post('conversations/:id/close') @HttpCode(200) close(@CurrentUser() me: AuthUser, @Id() id: string) { return this.chat.close(me.id, id); }
  /** A link that works for 5 minutes. */
  @Get('conversations/:id/files/:fileId') file(@CurrentUser() me: AuthUser, @Id() id: string, @Id('fileId') fileId: string) { return this.chat.file(me.id, id, fileId); }
  @Post('businesses/:id/report') @HttpCode(204) report(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReportDto) { return this.reports.report(me.id, id, dto); }
}
@RequireRoles('admin', 'support')
@Controller('admin/business-reports')
export class BusinessReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get() list(@Query() f: ReportFilterDto) { return this.reports.list(f); }
  @Post(':id/start') @HttpCode(200) start(@CurrentUser() me: AuthUser, @Id() id: string) { return this.reports.start(me.id, id); }
  @Get(':id/messages') messages(@CurrentUser() me: AuthUser, @Id() id: string, @Query() p: MessagePageDto) { return this.reports.messages(me.id, id, p); }
  @Get(':id/files/:fileId') file(@CurrentUser() me: AuthUser, @Id() id: string, @Id('fileId') fileId: string) { return this.reports.file(me.id, id, fileId); }
  @Post(':id/close') @HttpCode(200) close(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.reports.close(me.id, id, dto.reason); }
}
