import { Module, forwardRef } from '@nestjs/common';
import { AutomationModule } from '../automation/automation.module';
import { ProjectsModule } from '../projects/projects.module';
import { TicketAccessService } from '../tickets/ticket-access.service';
import { GithubController } from './github.controller';
import { GithubService } from './github.service';

@Module({
  imports: [ProjectsModule, forwardRef(() => AutomationModule)],
  controllers: [GithubController],
  providers: [GithubService, TicketAccessService],
  exports: [GithubService],
})
export class GithubModule {}
