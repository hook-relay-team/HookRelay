import type { RequestHandler } from 'express';
import { pid, uid, valid } from '../lib/http.js';
import * as apiKeys from '../services/api-key.service.js';
import * as endpoints from '../services/endpoint.service.js';
import * as eventTypes from '../services/event-type.service.js';
import * as projects from '../services/project.service.js';
import * as ak from '../schemas/api-key.js';
import * as ep from '../schemas/endpoint.js';
import * as et from '../schemas/event-type.js';
import * as pr from '../schemas/project.js';
import { idParams } from '../schemas/common.js';

// ----- projects
export const listProjects: RequestHandler = async (req, res) => {
  res.json({ projects: await projects.listProjects(uid(req)) });
};
export const createProject: RequestHandler = async (req, res) => {
  const { name } = valid(req, 'body', pr.createProjectBody);
  res.status(201).json({ project: await projects.createProject(uid(req), name) });
};
export const getProject: RequestHandler = async (req, res) => {
  res.json({
    project: projects.serializeProject(await projects.getOwnedProject(pid(req), uid(req))),
  });
};
export const updateProject: RequestHandler = async (req, res) => {
  const project = await projects.getOwnedProject(pid(req), uid(req));
  res.json({
    project: await projects.updateProject(project, valid(req, 'body', pr.updateProjectBody)),
  });
};
export const deleteProject: RequestHandler = async (req, res) => {
  await projects.purgeProject(pid(req));
  res.status(204).end();
};

// ----- api keys
export const listApiKeys: RequestHandler = async (req, res) => {
  res.json({ apiKeys: await apiKeys.listApiKeys(pid(req)) });
};
export const createApiKey: RequestHandler = async (req, res) => {
  const { name } = valid(req, 'body', ak.createApiKeyBody);
  res.status(201).json({ apiKey: await apiKeys.createApiKey(pid(req), name) });
};
export const revokeApiKey: RequestHandler = async (req, res) => {
  const { keyId } = valid(req, 'params', idParams('keyId'));
  res.json({ apiKey: await apiKeys.revokeApiKey(pid(req), keyId as string) });
};

// ----- event types
export const listEventTypes: RequestHandler = async (req, res) => {
  res.json({ eventTypes: await eventTypes.listEventTypes(pid(req)) });
};
export const createEventType: RequestHandler = async (req, res) => {
  const body = valid(req, 'body', et.createEventTypeBody);
  res.status(201).json({ eventType: await eventTypes.createEventType(pid(req), body) });
};
export const updateEventType: RequestHandler = async (req, res) => {
  const { typeId } = valid(req, 'params', idParams('typeId'));
  const body = valid(req, 'body', et.updateEventTypeBody);
  res.json({ eventType: await eventTypes.updateEventType(pid(req), typeId as string, body) });
};
export const deleteEventType: RequestHandler = async (req, res) => {
  const { typeId } = valid(req, 'params', idParams('typeId'));
  await eventTypes.deleteEventType(pid(req), typeId as string);
  res.status(204).end();
};

// ----- endpoints
const endpointId = (req: Parameters<RequestHandler>[0]) =>
  valid(req, 'params', idParams('endpointId')).endpointId as string;

export const listEndpoints: RequestHandler = async (req, res) => {
  res.json({ endpoints: await endpoints.listEndpoints(pid(req)) });
};
export const createEndpoint: RequestHandler = async (req, res) => {
  const body = valid(req, 'body', ep.createEndpointBody);
  res.status(201).json({ endpoint: await endpoints.createEndpoint(pid(req), body) });
};
export const getEndpoint: RequestHandler = async (req, res) => {
  const doc = await endpoints.getEndpoint(pid(req), endpointId(req));
  res.json({ endpoint: endpoints.serializeEndpoint(doc) });
};
export const updateEndpoint: RequestHandler = async (req, res) => {
  const body = valid(req, 'body', ep.updateEndpointBody);
  res.json({ endpoint: await endpoints.updateEndpoint(pid(req), endpointId(req), body) });
};
export const replaceEndpoint: RequestHandler = async (req, res) => {
  const body = valid(req, 'body', ep.createEndpointBody);
  res.json({ endpoint: await endpoints.replaceEndpoint(pid(req), endpointId(req), body) });
};
export const deleteEndpoint: RequestHandler = async (req, res) => {
  await endpoints.deleteEndpoint(pid(req), endpointId(req));
  res.status(204).end();
};
export const revealSecret: RequestHandler = async (req, res) => {
  res.json(await endpoints.revealSecret(pid(req), endpointId(req)));
};
export const rotateSecret: RequestHandler = async (req, res) => {
  res.json(await endpoints.rotateSecret(pid(req), endpointId(req)));
};
export const testEndpoint: RequestHandler = async (req, res) => {
  const body = valid(req, 'body', ep.testEndpointBody);
  res.json({ result: await endpoints.sendTestEvent(pid(req), endpointId(req), body) });
};
