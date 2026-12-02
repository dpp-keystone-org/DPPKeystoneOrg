/**
 * @file test-remote-api-test.mjs
 * @description Wrapper around `scripts/test-remote-api.mjs` that runs all remote-feasible
 * HTTP API integration tests against the Cloud Run staging deployment (`dpp-keystone-api-staging`).
 *
 * Usage:
 *   node scripts/test-remote-api-test.mjs [extra Jest flags...]
 *   npm run test:api:test-env
 */
import { runRemoteApiTests } from './test-remote-api.mjs';

export const TEST_API_BASE_URL = 'https://dpp-keystone-api-staging-603578230716.europe-west1.run.app';

const rawArgs = process.argv.slice(2);
const extraJestArgs = rawArgs[0] === '--' ? rawArgs.slice(1) : rawArgs;

runRemoteApiTests(TEST_API_BASE_URL, extraJestArgs)
    .then((exitCode) => process.exit(exitCode))
    .catch((err) => {
        console.error(`[Remote API Tests - Test Env] Error: ${err.message}`);
        process.exit(1);
    });
