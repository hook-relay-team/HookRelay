import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { env, isProd } from '../config/env.js';
import { ACCESS_COOKIE } from '../middlewares/auth.js';
import { sha256, randomToken } from '../lib/crypto.js';
import { badRequest, conflict, unauthorized } from '../lib/errors.js';
import { sendMail } from '../lib/mailer.js';
import { AuthToken, RefreshToken, User } from '../models/user.js';
import { Project } from '../models/project.js';
import { purgeProject } from './project.service.js';

export const REFRESH_COOKIE = 'hr_refresh';
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

export function publicUser(u: InstanceType<typeof User>) {
  return {
    id: u.id as string,
    email: u.email,
    name: u.name,
    emailVerified: u.emailVerified,
    createdAt: u.createdAt.toISOString(),
  };
}

const cookieBase = { httpOnly: true, secure: isProd, sameSite: 'lax' } as const;

export function clearSession(res: Response) {
  res.clearCookie(ACCESS_COOKIE, { ...cookieBase, path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...cookieBase, path: '/api/auth' });
}

/** Issues an access JWT and a new (hashed-at-rest) refresh token, both as httpOnly cookies. */
async function issueSession(res: Response, userId: string, familyId: string = randomUUID()) {
  const access = jwt.sign({}, env.JWT_ACCESS_SECRET, {
    subject: userId,
    algorithm: 'HS256',
    expiresIn: env.ACCESS_TOKEN_TTL_MIN * 60,
  });
  const refresh = randomToken(48);
  const ttl = env.REFRESH_TOKEN_TTL_DAYS * DAY;
  await RefreshToken.create({
    userId,
    tokenHash: sha256(refresh),
    familyId,
    expiresAt: new Date(Date.now() + ttl),
  });
  res.cookie(ACCESS_COOKIE, access, {
    ...cookieBase,
    path: '/',
    maxAge: env.ACCESS_TOKEN_TTL_MIN * MIN,
  });
  res.cookie(REFRESH_COOKIE, refresh, { ...cookieBase, path: '/api/auth', maxAge: ttl });
}

async function sendVerification(user: InstanceType<typeof User>) {
  const token = randomToken();
  await AuthToken.create({
    userId: user._id,
    type: 'verify',
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + 2 * DAY),
  });
  await sendMail({
    to: user.email,
    subject: 'Verify your HookRelay email',
    text: `Welcome to HookRelay!\n\nVerify your email: ${env.APP_URL}/verify-email?token=${token}\n\nThe link expires in 48 hours.`,
  });
}

export async function signup(
  res: Response,
  input: { email: string; name: string; password: string },
) {
  if (await User.exists({ email: input.email.toLowerCase() })) {
    throw conflict('An account with this email already exists');
  }
  const user = await User.create({
    email: input.email,
    name: input.name,
    passwordHash: await argon2.hash(input.password),
  });
  await sendVerification(user);
  await issueSession(res, user.id as string);
  return publicUser(user);
}

// Used to spend the same time on unknown emails as on wrong passwords (no user enumeration).
const dummyHash = argon2.hash('hookrelay-dummy-password');

export async function login(res: Response, input: { email: string; password: string }) {
  const user = await User.findOne({ email: input.email.toLowerCase() });
  const ok = await argon2.verify(user?.passwordHash ?? (await dummyHash), input.password);
  if (!user || !ok) throw unauthorized('Invalid email or password');
  await issueSession(res, user.id as string);
  return publicUser(user);
}

export async function refresh(res: Response, token: string | undefined) {
  if (!token) throw unauthorized('No refresh token');
  const rt = await RefreshToken.findOne({ tokenHash: sha256(token) });
  if (!rt || rt.expiresAt < new Date()) {
    clearSession(res);
    throw unauthorized('Session expired');
  }
  // shortcut: two tabs refreshing concurrently trip reuse detection and log out; add a grace window if that hurts.
  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: rt._id, revokedAt: null },
    { revokedAt: new Date() },
  );
  if (!claimed) {
    // A rotated token was presented again: treat as theft and revoke the whole family.
    await RefreshToken.updateMany(
      { familyId: rt.familyId, revokedAt: null },
      { revokedAt: new Date() },
    );
    clearSession(res);
    throw unauthorized('Session expired');
  }
  await issueSession(res, rt.userId.toString(), rt.familyId);
}

export async function logout(res: Response, token: string | undefined) {
  if (token) {
    const rt = await RefreshToken.findOne({ tokenHash: sha256(token) });
    if (rt) {
      await RefreshToken.updateMany(
        { familyId: rt.familyId, revokedAt: null },
        { revokedAt: new Date() },
      );
    }
  }
  clearSession(res);
}

export async function forgotPassword(email: string) {
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) return; // same response either way: don't reveal which emails exist
  const token = randomToken();
  await AuthToken.create({
    userId: user._id,
    type: 'reset',
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + 60 * MIN),
  });
  await sendMail({
    to: user.email,
    subject: 'Reset your HookRelay password',
    text: `Reset your password: ${env.APP_URL}/reset-password?token=${token}\n\nThe link expires in 1 hour. If you did not request this, ignore this email.`,
  });
}

/** Consumes a one-time token (deleted atomically so it cannot be reused). */
async function consumeToken(token: string, type: 'verify' | 'reset') {
  const t = await AuthToken.findOneAndDelete({ tokenHash: sha256(token), type });
  if (!t || t.expiresAt < new Date()) throw badRequest('This link is invalid or has expired');
  return t.userId;
}

export async function resetPassword(token: string, password: string) {
  const userId = await consumeToken(token, 'reset');
  await User.updateOne({ _id: userId }, { passwordHash: await argon2.hash(password) });
  await RefreshToken.deleteMany({ userId }); // sign out everywhere
}

export async function verifyEmail(token: string) {
  const userId = await consumeToken(token, 'verify');
  await User.updateOne({ _id: userId }, { emailVerified: true });
}

export async function resendVerification(userId: string) {
  const user = await User.findById(userId);
  if (!user || user.emailVerified) return;
  await AuthToken.deleteMany({ userId, type: 'verify' });
  await sendVerification(user);
}

export async function getUser(userId: string) {
  const user = await User.findById(userId);
  if (!user) throw unauthorized();
  return user;
}

export async function updateName(userId: string, name: string) {
  const user = await getUser(userId);
  user.name = name;
  await user.save();
  return publicUser(user);
}

async function assertPassword(userId: string, password: string) {
  const user = await getUser(userId);
  if (!(await argon2.verify(user.passwordHash, password))) throw badRequest('Incorrect password');
  return user;
}

export async function changePassword(userId: string, current: string, next: string) {
  const user = await assertPassword(userId, current);
  user.passwordHash = await argon2.hash(next);
  await user.save();
}

export async function deleteAccount(res: Response, userId: string, password: string) {
  await assertPassword(userId, password);
  const projects = await Project.find({ ownerId: userId }, '_id').lean();
  for (const p of projects) await purgeProject(p._id);
  await Promise.all([
    RefreshToken.deleteMany({ userId }),
    AuthToken.deleteMany({ userId }),
    User.deleteOne({ _id: userId }),
  ]);
  clearSession(res);
}
