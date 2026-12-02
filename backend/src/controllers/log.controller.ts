import type { Request, RequestHandler } from 'express';
import { pid, valid } from '../lib/http.js';
import { idParams } from '../schemas/common.js';
import * as s from '../schemas/logs.js';
import * as logs from '../services/log.service.js';
import * as stats from '../services/stats.service.js';

const param = (req: Request, name: string) => valid(req, 'params', idParams(name))[name] as string;

export const listEvents: RequestHandler = async (req, res) => {
  res.json(await logs.listEvents(pid(req), valid(req, 'query', s.listEventsQuery)));
};
export const getEvent: RequestHandler = async (req, res) => {
  res.json({ event: await logs.getEvent(pid(req), param(req, 'eventId')) });
};
export const resendEvent: RequestHandler = async (req, res) => {
  const { endpointId } = valid(req, 'body', s.resendBody);
  const delivery = await logs.resendEvent(pid(req), param(req, 'eventId'), endpointId);
  res.status(202).json({ delivery });
};

export const listDeliveries: RequestHandler = async (req, res) => {
  res.json(await logs.listDeliveries(pid(req), valid(req, 'query', s.listDeliveriesQuery)));
};
export const getDelivery: RequestHandler = async (req, res) => {
  res.json({ delivery: await logs.getDelivery(pid(req), param(req, 'deliveryId')) });
};
export const retryDelivery: RequestHandler = async (req, res) => {
  res.status(202).json({ delivery: await logs.retryDelivery(pid(req), param(req, 'deliveryId')) });
};
export const bulkReplay: RequestHandler = async (req, res) => {
  res.status(202).json(await logs.bulkReplay(pid(req), valid(req, 'body', s.replayBody)));
};

export const projectStats: RequestHandler = async (req, res) => {
  res.json(await stats.projectStats(pid(req), valid(req, 'query', s.statsQuery).range));
};
export const endpointStats: RequestHandler = async (req, res) => {
  res.json(await stats.endpointStats(pid(req), param(req, 'endpointId')));
};
