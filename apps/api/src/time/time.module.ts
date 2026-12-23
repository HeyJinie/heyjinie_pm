import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { TicketAccessService } from '../tickets/ticket-access.service';
import { TimeController } from './time.controller';
import { TimeService } from './time.service';

@Module({
  imports: [ProjectsModule],
  controllers: [TimeController],
  providers: [TimeService, TicketAccessService],
})
export class TimeModule {}
