import { writeFileSync } from 'node:fs';
import { buildOpenApiDocument } from '../docs/openapi.js';

writeFileSync('openapi.json', JSON.stringify(buildOpenApiDocument(), null, 2) + '\n');
console.log('Wrote openapi.json');
