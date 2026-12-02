import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmetModule from 'helmet';
import { fileURLToPath } from 'node:url';
import swaggerUi from 'swagger-ui-express';
import { buildOpenApiDocument } from './docs/openapi.js';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { apiLimiter } from './middlewares/rateLimit.js';
import { requestId } from './middlewares/requestId.js';
import { authRouter, meRouter } from './routes/auth.routes.js';
import { healthRouter } from './routes/health.routes.js';
import { projectRouter } from './routes/project.routes.js';
import { v1Router } from './routes/v1.routes.js';

// Vercel's CJS type resolution sees helmet's default export as the module namespace; unwrap it.
const helmet = ((helmetModule as { default?: unknown }).default ?? helmetModule) as () => express.RequestHandler;

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind nginx / a load balancer
  app.disable('x-powered-by');

  app.use(requestId);
  app.use(pinoHttp({ logger, genReqId: (req) => req.id }));
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || env.CORS_ORIGINS.includes(origin)),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: env.MAX_PAYLOAD_BYTES }));
  app.use(cookieParser());

  app.use(healthRouter);
  // The API's own landing page and assets (backend/public), resolved from this file so it works from src/ and dist/.
  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
  const spec = buildOpenApiDocument();
  app.get('/api/openapi.json', (_req, res) => {
    res.json(spec);
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(spec, {
      customSiteTitle: 'HookRelay API',
      swaggerOptions: { persistAuthorization: true, tryItOutEnabled: true },
    }),
  );
  app.use('/api', apiLimiter);
  app.use('/api/auth', authRouter);
  app.use('/api/me', meRouter);
  app.use('/api/projects', projectRouter);
  app.use('/api/v1', v1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
