import { Router } from 'express';
import { ingest } from '../controllers/event.controller.js';
import { apiKeyAuth, apiKeyLimiter } from '../middlewares/apiKeyAuth.js';
import { validate } from '../middlewares/validate.js';
import { ingestBody } from '../schemas/event.js';

/** Public ingestion API, authenticated with a project API key. */
export const v1Router = Router();
v1Router.use(apiKeyAuth, apiKeyLimiter);
v1Router.post('/events', validate({ body: ingestBody }), ingest);
