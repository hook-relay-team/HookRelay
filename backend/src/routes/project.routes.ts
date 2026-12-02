import { Router } from 'express';
import * as c from '../controllers/project.controller.js';
import * as l from '../controllers/log.controller.js';
import * as s from '../schemas/logs.js';
import { requireAuth } from '../middlewares/auth.js';
import { requireProject } from '../middlewares/projectAccess.js';
import { validate } from '../middlewares/validate.js';
import { idParams, projectParams } from '../schemas/common.js';
import * as ak from '../schemas/api-key.js';
import * as ep from '../schemas/endpoint.js';
import * as et from '../schemas/event-type.js';
import * as pr from '../schemas/project.js';

export const projectRouter = Router();
projectRouter.use(requireAuth);

projectRouter.get('/', c.listProjects);
projectRouter.post('/', validate({ body: pr.createProjectBody }), c.createProject);

const scoped = Router({ mergeParams: true });
projectRouter.use('/:projectId', validate({ params: projectParams }), requireProject, scoped);

scoped.get('/', c.getProject);
scoped.patch('/', validate({ body: pr.updateProjectBody }), c.updateProject);
scoped.delete('/', c.deleteProject);

scoped.get('/api-keys', c.listApiKeys);
scoped.post('/api-keys', validate({ body: ak.createApiKeyBody }), c.createApiKey);
scoped.delete('/api-keys/:keyId', validate({ params: idParams('keyId') }), c.revokeApiKey);

scoped.get('/event-types', c.listEventTypes);
scoped.post('/event-types', validate({ body: et.createEventTypeBody }), c.createEventType);
scoped.patch(
  '/event-types/:typeId',
  validate({ params: idParams('typeId'), body: et.updateEventTypeBody }),
  c.updateEventType,
);
scoped.delete('/event-types/:typeId', validate({ params: idParams('typeId') }), c.deleteEventType);

const endpointId = validate({ params: idParams('endpointId') });
scoped.get('/endpoints', c.listEndpoints);
scoped.post('/endpoints', validate({ body: ep.createEndpointBody }), c.createEndpoint);
scoped.get('/endpoints/:endpointId', endpointId, c.getEndpoint);
scoped.put(
  '/endpoints/:endpointId',
  validate({ params: idParams('endpointId'), body: ep.createEndpointBody }),
  c.replaceEndpoint,
);
scoped.patch(
  '/endpoints/:endpointId',
  validate({ params: idParams('endpointId'), body: ep.updateEndpointBody }),
  c.updateEndpoint,
);
scoped.delete('/endpoints/:endpointId', endpointId, c.deleteEndpoint);
scoped.get('/endpoints/:endpointId/secret', endpointId, c.revealSecret);
scoped.post('/endpoints/:endpointId/rotate-secret', endpointId, c.rotateSecret);
scoped.post(
  '/endpoints/:endpointId/test',
  validate({ params: idParams('endpointId'), body: ep.testEndpointBody }),
  c.testEndpoint,
);

scoped.get('/endpoints/:endpointId/stats', endpointId, l.endpointStats);

scoped.get('/events', validate({ query: s.listEventsQuery }), l.listEvents);
scoped.get('/events/:eventId', validate({ params: idParams('eventId') }), l.getEvent);
scoped.post(
  '/events/:eventId/resend',
  validate({ params: idParams('eventId'), body: s.resendBody }),
  l.resendEvent,
);

scoped.get('/deliveries', validate({ query: s.listDeliveriesQuery }), l.listDeliveries);
// Registered before /:deliveryId so "replay" is not read as an id.
scoped.post('/deliveries/replay', validate({ body: s.replayBody }), l.bulkReplay);
scoped.get('/deliveries/:deliveryId', validate({ params: idParams('deliveryId') }), l.getDelivery);
scoped.post(
  '/deliveries/:deliveryId/retry',
  validate({ params: idParams('deliveryId') }),
  l.retryDelivery,
);

scoped.get('/stats', validate({ query: s.statsQuery }), l.projectStats);
