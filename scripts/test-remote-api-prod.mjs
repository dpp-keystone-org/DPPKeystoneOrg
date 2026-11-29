/**
 * @file test-remote-api-prod.mjs
 * @description Wrapper around `scripts/test-remote-api.mjs` that runs all remote-feasible
 * HTTP API integration tests against the permanent production API domain.
 *
 * Usage:
 *   node scripts/test-remote-api-prod.mjs [extra Jest flags...]
 *   npm run test:api:prod
 */
import { runRemoteApiTests } from './test-remote-api.mjs';

export const PROD_API_BASE_URL = 'https://api.dpp-keystone.org';

const rawArgs = process.argv.slice(2);
const extraJestArgs = rawArgs[0] === '--' ? rawArgs.slice(1) : rawArgs;

runRemoteApiTests(PROD_API_BASE_URL, extraJestArgs)
    .then((exitCode) => process.exit(exitCode))
    .catch((err) => {
        console.error(`[Remote API Tests - Prod] Error: ${err.message}`);
        process.exit(1);
    });
