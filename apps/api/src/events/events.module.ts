import { Global, Module, forwardRef } from '@nestjs/common';
import { AutomationModule } from '../automation/automation.module';
import { TicketEventsService } from './ticket-events.service';

@Global()
@Module({
  imports: [forwardRef(() => AutomationModule)],
  providers: [TicketEventsService],
  exports: [TicketEventsService],
})
export class EventsModule {}
