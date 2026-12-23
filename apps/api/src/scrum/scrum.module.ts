import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { ScrumController } from './scrum.controller';
import { ScrumService } from './scrum.service';

@Module({
  imports: [ProjectsModule],
  controllers: [ScrumController],
  providers: [ScrumService],
})
export class ScrumModule {}
