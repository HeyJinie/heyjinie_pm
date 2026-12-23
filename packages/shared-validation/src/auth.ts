import { z } from 'zod';
import { emailSchema } from './primitives';

export const PASSWORD_MIN_LENGTH = 12;
/** Upper bound protects Argon2 from oversized inputs (hashing cost is per byte). */
export const PASSWORD_MAX_LENGTH = 128;

/**
 * NIST SP 800-63B style: length over composition rules. Breached-password
 * screening can be added later without changing callers.
 */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters`)
  .refine((value) => value.trim().length === value.length, {
    message: 'Password cannot start or end with spaces',
  });

/** Opaque token from an email link: base64url, 43 chars for 32 bytes. */
export const emailTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32,128}$/, 'This link is invalid');

export const loginSchema = z.object({
  email: emailSchema,
  // Not validated against the policy: existing passwords may predate it.
  password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX_LENGTH),
  organizationSlug: z.string().trim().min(1).max(100).optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const quickLoginSchema = z.object({
  email: emailSchema,
});
export type QuickLoginInput = z.infer<typeof quickLoginSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: emailTokenSchema,
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const acceptInvitationSchema = z.object({
  token: emailTokenSchema,
  name: z.string().trim().min(1, 'Enter your name').max(200).optional(),
  password: passwordSchema,
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
