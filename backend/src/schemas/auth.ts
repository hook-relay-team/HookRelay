import { z } from './zod.js';

const password = z.string().min(8).max(128);

export const signupBody = z
  .object({
    email: z.email().max(254),
    name: z.string().trim().min(1).max(100),
    password,
  })
  .openapi('SignupBody');

export const loginBody = z
  .object({ email: z.email(), password: z.string().min(1).max(128) })
  .openapi('LoginBody');

export const forgotBody = z.object({ email: z.email() }).openapi('ForgotPasswordBody');
export const resetBody = z
  .object({ token: z.string().min(10).max(200), password })
  .openapi('ResetPasswordBody');
export const verifyBody = z
  .object({ token: z.string().min(10).max(200) })
  .openapi('VerifyEmailBody');

export const updateProfileBody = z
  .object({ name: z.string().trim().min(1).max(100) })
  .openapi('UpdateProfileBody');
export const changePasswordBody = z
  .object({ currentPassword: z.string().min(1).max(128), newPassword: password })
  .openapi('ChangePasswordBody');
export const deleteAccountBody = z
  .object({ password: z.string().min(1).max(128) })
  .openapi('DeleteAccountBody');

export const userResponse = z
  .object({
    id: z.string(),
    email: z.email(),
    name: z.string(),
    emailVerified: z.boolean(),
    createdAt: z.string(),
  })
  .openapi('User');

export type SignupBody = z.infer<typeof signupBody>;
export type LoginBody = z.infer<typeof loginBody>;
