import { Injectable } from '@nestjs/common';
import type { UserDetail } from '@hey/shared-types';
import {
  AVATAR_MAX_BYTES,
  AVATAR_MIME_TYPES,
  type UpdateMyProfileInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { extensionOf, matchesSignature } from '../storage/file-signature';
import { StorageService } from '../storage/storage.service';
import { toUserDetail, userDetailSelect } from './users.mapper';

const AVATAR_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/** Stable app URL for a user's photo; `v` busts browser caches on change. */
export const avatarPath = (userId: string, fileId: string) =>
  `/api/v1/users/${userId}/avatar?v=${fileId}`;

/**
 * Self-service profile (P1-09). Employees edit only personal fields; the
 * organization structure (designation, department, manager, roles) stays
 * with administrators via UsersService.
 */
@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async get(auth: AuthContext): Promise<UserDetail> {
    const row = await this.prisma.user.findFirst({
      where: { id: auth.userId, organizationId: auth.organizationId, deletedAt: null },
      select: userDetailSelect,
    });
    if (!row) throw AppException.unauthenticated();
    return toUserDetail(row);
  }

  async update(
    auth: AuthContext,
    input: UpdateMyProfileInput,
    meta: RequestMeta,
  ): Promise<UserDetail> {
    const current = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { workDayStart: true, workDayEnd: true },
    });
    const start = input.workDayStart !== undefined ? input.workDayStart : current.workDayStart;
    const end = input.workDayEnd !== undefined ? input.workDayEnd : current.workDayEnd;
    if (start && end && end <= start) {
      throw AppException.validation([
        { path: 'workDayEnd', message: 'End time must be after start time' },
      ]);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: auth.userId }, data: input });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'user.profile.updated',
          resourceType: 'user',
          resourceId: auth.userId,
          meta,
          metadata: { fields: Object.keys(input) },
        },
        tx,
      );
    });
    return this.get(auth);
  }

  async setAvatar(
    auth: AuthContext,
    file: Express.Multer.File | undefined,
    meta: RequestMeta,
  ): Promise<UserDetail> {
    if (!file) throw AppException.validation([{ path: 'file', message: 'Choose an image' }]);
    if (file.size > AVATAR_MAX_BYTES) {
      throw AppException.validation([{ path: 'file', message: 'Images must be 2 MB or smaller' }]);
    }
    const mimeAllowed = (AVATAR_MIME_TYPES as readonly string[]).includes(file.mimetype);
    if (!mimeAllowed || !AVATAR_EXTENSIONS.has(extensionOf(file.originalname))) {
      throw AppException.validation([{ path: 'file', message: 'Use a PNG, JPEG or WebP image' }]);
    }
    // Trust the bytes, not the declared type (PRD 9.2).
    if (!matchesSignature(file.mimetype, file.buffer)) {
      throw AppException.validation([{ path: 'file', message: 'The file is not a valid image' }]);
    }

    const storageKey = await this.storage.put(auth.organizationId, file.buffer, file.mimetype);
    await this.prisma.$transaction(async (tx) => {
      const asset = await tx.fileAsset.create({
        data: {
          organizationId: auth.organizationId,
          uploadedById: auth.userId,
          storageKey,
          originalName: `avatar${extensionOf(file.originalname)}`,
          mimeType: file.mimetype,
          sizeBytes: file.size,
        },
      });
      await tx.user.update({
        where: { id: auth.userId },
        data: { avatarFileId: asset.id, avatarUrl: avatarPath(auth.userId, asset.id) },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'user.avatar.updated',
          resourceType: 'user',
          resourceId: auth.userId,
          meta,
          metadata: { sizeBytes: file.size, mimeType: file.mimetype },
        },
        tx,
      );
    });
    return this.get(auth);
  }

  async removeAvatar(auth: AuthContext, meta: RequestMeta): Promise<UserDetail> {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: auth.userId },
        data: { avatarFileId: null, avatarUrl: null },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'user.avatar.removed',
          resourceType: 'user',
          resourceId: auth.userId,
          meta,
        },
        tx,
      );
    });
    return this.get(auth);
  }

  /**
   * Short-lived URL for a colleague's photo. Any signed-in member of the same
   * organization may see it (avatars appear on tickets, chat and boards);
   * other organizations get 404.
   */
  async avatarUrl(auth: AuthContext, userId: string): Promise<string> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: auth.organizationId, deletedAt: null },
      select: { avatarFile: { select: { storageKey: true, originalName: true } } },
    });
    if (!user?.avatarFile) throw AppException.notFound('No profile photo.');
    const { url } = await this.storage.signedGetUrl(
      user.avatarFile.storageKey,
      user.avatarFile.originalName,
      'inline',
    );
    return url;
  }
}
