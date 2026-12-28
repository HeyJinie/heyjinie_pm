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

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(PASSWORD_MAX_LENGTH),
    newPassword: passwordSchema,
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ['newPassword'],
    message: 'Choose a password that is different from the current one',
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const acceptInvitationSchema = z.object({
  token: emailTokenSchema,
  name: z.string().trim().min(1, 'Enter your name').max(200).optional(),
  password: passwordSchema,
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

// ----- Two-factor sign-in (P1-10) -----

/** A 6-digit authenticator code, or a recovery code like "abcde-fghij". */
export const twoFactorCodeSchema = z
  .string()
  .trim()
  .min(6, 'Enter the 6-digit code')
  .max(20, 'That code is too long');

export const enableTwoFactorSchema = z.object({ code: twoFactorCodeSchema });
export type EnableTwoFactorInput = z.infer<typeof enableTwoFactorSchema>;

export const verifyTwoFactorSchema = z.object({
  challengeToken: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/, 'Sign in again'),
  code: twoFactorCodeSchema,
});
export type VerifyTwoFactorInput = z.infer<typeof verifyTwoFactorSchema>;

export const disableTwoFactorSchema = z.object({
  password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX_LENGTH),
  code: twoFactorCodeSchema,
});
export type DisableTwoFactorInput = z.infer<typeof disableTwoFactorSchema>;

export const regenerateRecoveryCodesSchema = z.object({ code: twoFactorCodeSchema });
export type RegenerateRecoveryCodesInput = z.infer<typeof regenerateRecoveryCodesSchema>;
