import { Body, Controller, Post } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { RateLimitService } from '../../../services/redis/rate-limit.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { UploadLinksDto } from '../dtos/uploads.dto.js';

/** Files go from the browser straight to Azure, never through this API. */
@Controller('uploads')
export class UploadsController {
  constructor(private readonly storage: StorageService, private readonly limit: RateLimitService) {}
  /** Send each file with "PUT url" and the given headers. Then use its "key" in the request that needs the file. Images up to 5 MB, PDF up to 10 MB. */
  @Post() async links(@CurrentUser() me: AuthUser, @Body() dto: UploadLinksDto) {
    await this.limit.hit(`uploads:${me.id}`, 200, 3600);
    return Promise.all(Array.from({ length: dto?.count ?? 1 }, () => this.storage.uploadLink(me.id)));
  }
}
