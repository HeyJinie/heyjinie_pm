import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { PermissionKey } from '@hey/shared-types';
import {
  createChatChannelSchema,
  createChatMessageSchema,
  openDirectChatSchema,
  searchChatQuerySchema,
  updateChatMessageSchema,
  type CreateChatChannelInput,
  type CreateChatMessageInput,
  type OpenDirectChatInput,
  type SearchChatQuery,
  type UpdateChatMessageInput,
} from '@hey/shared-validation';
import { memoryStorage } from 'multer';
import { CurrentAuth, type AuthContext } from '../auth/auth-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { ChatService } from './chat.service';

@ApiTags('chat')
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('channels')
  list(@CurrentAuth() auth: AuthContext, @CurrentPermissions() permissions: Set<PermissionKey>) {
    return this.chat.listChannels(auth, permissions);
  }

  @Get('contacts')
  contacts(@CurrentAuth() auth: AuthContext) {
    return this.chat.listContacts(auth);
  }

  @Post('dm')
  openDirect(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(openDirectChatSchema)) body: OpenDirectChatInput,
  ) {
    return this.chat.openDirectChat(auth, body);
  }

  @Post('channels')
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(createChatChannelSchema)) body: CreateChatChannelInput,
  ) {
    return this.chat.createChannel(auth, body, permissions);
  }

  @Get('search')
  search(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(searchChatQuerySchema)) query: SearchChatQuery,
  ) {
    return this.chat.search(auth, query.q);
  }

  @Get('channels/:id/messages')
  messages(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.listMessages(auth, id);
  }

  @Post('channels/:id/messages')
  post(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(createChatMessageSchema)) body: CreateChatMessageInput,
  ) {
    return this.chat.postMessage(auth, id, body);
  }

  @Patch('messages/:id')
  edit(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateChatMessageSchema)) body: UpdateChatMessageInput,
  ) {
    return this.chat.editMessage(auth, id, body);
  }

  @Delete('messages/:id')
  remove(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.deleteMessage(auth, id);
  }

  @Post('channels/:id/messages/:messageId/pin')
  pin(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ) {
    return this.chat.pin(auth, id, messageId);
  }

  @Post('messages/:id/attachments')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  attach(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.chat.attach(auth, id, file);
  }
}
