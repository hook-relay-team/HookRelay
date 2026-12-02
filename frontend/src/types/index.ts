import type { components } from './api';

/** Friendly names for the schemas generated from backend/openapi.json (`npm run gen:api`). */
type S = components['schemas'];

export type User = S['User'];
export type Project = S['Project'];
export type ProjectSettings = S['ProjectSettings'];
export type ApiKey = S['ApiKey'];
export type CreatedApiKey = S['CreatedApiKey'];
export type EventType = S['EventType'];
export type Endpoint = S['Endpoint'];
export type CreatedEndpoint = S['CreatedEndpoint'];
export type EndpointSecret = S['EndpointSecret'];
export type EndpointStats = S['EndpointStats'];
export type TestEndpointResult = S['TestEndpointResult'];
export type EventSummary = S['EventSummary'];
export type EventDetail = S['EventDetail'];
export type Delivery = S['Delivery'];
export type DeliveryDetail = S['DeliveryDetail'];
export type DeliveryAttempt = S['DeliveryAttempt'];
export type ProjectStats = S['ProjectStats'];

export type DeliveryStatus = Delivery['status'];
