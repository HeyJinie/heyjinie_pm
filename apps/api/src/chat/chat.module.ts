import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { StorageModule } from '../storage/storage.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [ProjectsModule, StorageModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}
