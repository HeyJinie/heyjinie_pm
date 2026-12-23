import { Inject, Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { APP_CONFIG, type AppConfig } from '../config/config.module';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Sends transactional email. Phase 1 sends inline; Phase 2 (P2-16) moves
 * delivery to a BullMQ queue with retries and delivery logging.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  /** Populated only with MAIL_TRANSPORT=memory (tests). */
  readonly outbox: MailMessage[] = [];

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.transporter =
      config.MAIL_TRANSPORT === 'smtp'
        ? nodemailer.createTransport({
            host: config.SMTP_HOST,
            port: config.SMTP_PORT,
            secure: config.SMTP_SECURE,
            auth: config.SMTP_USER
              ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD ?? '' }
              : undefined,
          })
        : null;
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.transporter) {
      this.outbox.push(message);
      return;
    }
    await this.transporter.sendMail({ from: this.config.MAIL_FROM, ...message });
  }

  /**
   * Fire-and-forget for flows where response timing must not reveal whether
   * an email was sent (account enumeration). Failures are logged, not thrown.
   */
  sendInBackground(message: MailMessage, context: string): void {
    this.send(message).catch((error: unknown) => {
      this.logger.error({ err: error, context }, 'Email delivery failed');
    });
  }
}
