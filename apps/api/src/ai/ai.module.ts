import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { TicketsModule } from '../tickets/tickets.module';
import { TicketAccessService } from '../tickets/ticket-access.service';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({
  imports: [ProjectsModule, TicketsModule],
  controllers: [AiController],
  providers: [AiService, TicketAccessService],
})
export class AiModule {}
