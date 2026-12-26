import { Body, Controller, Get, Param, ParseEnumPipe, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public, RequireRoles } from '../../../common/decorators/index.js';
import { PolicyDto } from '../dtos/policies.dto.js';
import { PolicySlug } from '../enums/policies.enums.js';
import { PoliciesService } from '../services/policies.service.js';

const Slug = () => Param('slug', new ParseEnumPipe(PolicySlug));

@Public()
@Controller('pages')
export class PoliciesController {
  constructor(private readonly policies: PoliciesService) {}
  @Get() written() { return this.policies.written(); }
  @Get(':slug') page(@Slug() slug: PolicySlug) { return this.policies.page(slug); }
}
@RequireRoles('admin')
@Controller('admin/pages')
export class AdminPoliciesController {
  constructor(private readonly policies: PoliciesService) {}
  @Get() pages() { return this.policies.pages(); }
  @Get(':slug/versions') versions(@Slug() slug: PolicySlug) { return this.policies.versions(slug); }
  /** Publishes a new version. */
  @Put(':slug') publish(@CurrentUser() me: AuthUser, @Slug() slug: PolicySlug, @Body() dto: PolicyDto) { return this.policies.publish(me.id, slug, dto); }
}
