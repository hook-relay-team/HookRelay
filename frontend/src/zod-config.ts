import { z } from 'zod';

// Zod's JIT compiles validators with `new Function`, which our Content-Security-Policy forbids
// (no 'unsafe-eval'). The plain interpreter is plenty fast for form validation.
// This must be the FIRST import of main.tsx: schemas are built at import time, before any code in
// main.tsx itself runs.
z.config({ jitless: true });
