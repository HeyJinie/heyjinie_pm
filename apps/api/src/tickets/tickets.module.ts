import { Module, forwardRef } from '@nestjs/common';
import { AutomationModule } from '../automation/automation.module';
import { ProjectsModule } from '../projects/projects.module';
import { StorageModule } from '../storage/storage.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { TicketAccessService } from './ticket-access.service';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';
import { TicketToolsController } from './ticket-tools.controller';
import { TicketToolsService } from './ticket-tools.service';

@Module({
  imports: [ProjectsModule, WorkflowsModule, StorageModule, forwardRef(() => AutomationModule)],
  controllers: [TicketsController, TicketToolsController],
  providers: [TicketsService, TicketAccessService, TicketToolsService],
  exports: [TicketsService, TicketAccessService],
})
export class TicketsModule {}
