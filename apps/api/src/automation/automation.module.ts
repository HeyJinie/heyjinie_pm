import { Module, forwardRef } from '@nestjs/common';
import { TicketsModule } from '../tickets/tickets.module';
import { AutomationController } from './automation.controller';
import { AutomationService } from './automation.service';

@Module({
  imports: [forwardRef(() => TicketsModule)],
  controllers: [AutomationController],
  providers: [AutomationService],
  exports: [AutomationService],
})
export class AutomationModule {}
