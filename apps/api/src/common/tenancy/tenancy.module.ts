import { Global, Module } from '@nestjs/common';
import { OrgRefsService } from './org-refs.service';

@Global()
@Module({
  providers: [OrgRefsService],
  exports: [OrgRefsService],
})
export class TenancyModule {}
