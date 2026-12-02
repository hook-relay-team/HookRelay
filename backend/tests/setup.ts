// Runs before every test file: gives config/env.ts a valid test environment.
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-1234';
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
process.env.ALLOW_PRIVATE_TARGETS ??= 'false';
