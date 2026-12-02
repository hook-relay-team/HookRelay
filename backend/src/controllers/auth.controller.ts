import type { Request, RequestHandler } from 'express';
import * as auth from '../services/auth.service.js';
import type { z } from '../schemas/zod.js';
import type * as s from '../schemas/auth.js';

const body = <T>(req: Request) => req.validated.body as T;
const refreshToken = (req: Request) =>
  (req.cookies as Record<string, string | undefined> | undefined)?.[auth.REFRESH_COOKIE];

export const signup: RequestHandler = async (req, res) => {
  res.status(201).json({ user: await auth.signup(res, body<z.infer<typeof s.signupBody>>(req)) });
};

export const login: RequestHandler = async (req, res) => {
  res.json({ user: await auth.login(res, body<z.infer<typeof s.loginBody>>(req)) });
};

export const refresh: RequestHandler = async (req, res) => {
  await auth.refresh(res, refreshToken(req));
  res.json({ ok: true });
};

export const logout: RequestHandler = async (req, res) => {
  await auth.logout(res, refreshToken(req));
  res.status(204).end();
};

export const forgotPassword: RequestHandler = async (req, res) => {
  await auth.forgotPassword(body<z.infer<typeof s.forgotBody>>(req).email);
  res.json({ ok: true });
};

export const resetPassword: RequestHandler = async (req, res) => {
  const { token, password } = body<z.infer<typeof s.resetBody>>(req);
  await auth.resetPassword(token, password);
  res.json({ ok: true });
};

export const verifyEmail: RequestHandler = async (req, res) => {
  await auth.verifyEmail(body<z.infer<typeof s.verifyBody>>(req).token);
  res.json({ ok: true });
};

export const resendVerification: RequestHandler = async (req, res) => {
  await auth.resendVerification(req.userId!);
  res.json({ ok: true });
};

export const me: RequestHandler = async (req, res) => {
  res.json({ user: auth.publicUser(await auth.getUser(req.userId!)) });
};

export const updateProfile: RequestHandler = async (req, res) => {
  res.json({
    user: await auth.updateName(req.userId!, body<z.infer<typeof s.updateProfileBody>>(req).name),
  });
};

export const changePassword: RequestHandler = async (req, res) => {
  const { currentPassword, newPassword } = body<z.infer<typeof s.changePasswordBody>>(req);
  await auth.changePassword(req.userId!, currentPassword, newPassword);
  res.json({ ok: true });
};

export const deleteAccount: RequestHandler = async (req, res) => {
  await auth.deleteAccount(
    res,
    req.userId!,
    body<z.infer<typeof s.deleteAccountBody>>(req).password,
  );
  res.status(204).end();
};
