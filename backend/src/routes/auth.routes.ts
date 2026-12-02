import { Router } from 'express';
import * as c from '../controllers/auth.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { authLimiter } from '../middlewares/rateLimit.js';
import { validate } from '../middlewares/validate.js';
import * as s from '../schemas/auth.js';

export const authRouter = Router();
authRouter.use(authLimiter);
authRouter.post('/signup', validate({ body: s.signupBody }), c.signup);
authRouter.post('/login', validate({ body: s.loginBody }), c.login);
authRouter.post('/refresh', c.refresh);
authRouter.post('/logout', c.logout);
authRouter.post('/forgot-password', validate({ body: s.forgotBody }), c.forgotPassword);
authRouter.post('/reset-password', validate({ body: s.resetBody }), c.resetPassword);
authRouter.post('/verify-email', validate({ body: s.verifyBody }), c.verifyEmail);
authRouter.post('/resend-verification', requireAuth, c.resendVerification);

export const meRouter = Router();
meRouter.use(requireAuth);
meRouter.get('/', c.me);
meRouter.patch('/', validate({ body: s.updateProfileBody }), c.updateProfile);
meRouter.post('/password', validate({ body: s.changePasswordBody }), c.changePassword);
meRouter.delete('/', validate({ body: s.deleteAccountBody }), c.deleteAccount);
