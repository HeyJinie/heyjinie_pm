import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { AppException } from '../common/http/app-exception';
import { APP_CONFIG, type AppConfig } from '../config/config.module';

@Injectable()
export class StorageService {
  private readonly client: S3Client | null;
  private readonly bucket: string | null;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    if (
      config.S3_ENDPOINT &&
      config.S3_BUCKET &&
      config.S3_ACCESS_KEY_ID &&
      config.S3_SECRET_ACCESS_KEY
    ) {
      this.bucket = config.S3_BUCKET;
      this.client = new S3Client({
        region: config.S3_REGION,
        endpoint: config.S3_ENDPOINT,
        forcePathStyle: config.S3_FORCE_PATH_STYLE,
        credentials: {
          accessKeyId: config.S3_ACCESS_KEY_ID,
          secretAccessKey: config.S3_SECRET_ACCESS_KEY,
        },
      });
    } else {
      this.client = null;
      this.bucket = null;
    }
  }

  async put(organizationId: string, buffer: Buffer, mimeType: string): Promise<string> {
    const client = this.requireClient();
    const key = `${organizationId}/${randomUUID()}`;
    await client.send(
      new PutObjectCommand({
        Bucket: this.bucket!,
        Key: key,
        Body: buffer,
        ContentType: mimeType,
      }),
    );
    return key;
  }

  /**
   * Short-lived signed URL. `inline` is for images shown in the page (avatars);
   * everything else downloads as an attachment so the browser never renders it.
   */
  async signedGetUrl(
    storageKey: string,
    downloadName: string,
    disposition: 'attachment' | 'inline' = 'attachment',
  ): Promise<{ url: string; expiresAt: string }> {
    const client = this.requireClient();
    const expiresIn = 60;
    const url = await getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket: this.bucket!,
        Key: storageKey,
        ResponseContentDisposition: `${disposition}; filename="${downloadName.replace(/"/g, '')}"`,
      }),
      { expiresIn },
    );
    return { url, expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString() };
  }

  private requireClient(): S3Client {
    if (!this.client || !this.bucket) {
      throw AppException.conflict('File storage is not configured.');
    }
    return this.client;
  }
}
