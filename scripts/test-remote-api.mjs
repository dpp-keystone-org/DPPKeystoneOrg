/**
 * @file test-remote-api.mjs
 * @description Core manual runner that executes all remote-feasible HTTP API integration
 * tests (health, EC validation, Keystone -> EC adaptation, HTML rendering, and HTTP
 * security hardening suites) against a live remote API deployment instead of booting
 * an ephemeral in-process test server.
 *
 * Usage:
 *   node scripts/test-remote-api.mjs <baseUrl> [extra Jest args...]
 *   node scripts/test-remote-api.mjs --url=<baseUrl> [extra Jest args...]
 *
 * Convenience environment wrappers:
 *   - scripts/test-remote-api-test.mjs (Cloud Run test deployment)
 *   - scripts/test-remote-api-prod.mjs (Permanent production domain)
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const TESTING_DIR = path.join(PROJECT_ROOT, 'testing');
const JEST_BIN = path.join(PROJECT_ROOT, 'node_modules', 'jest', 'bin', 'jest.js');

export const REMOTE_API_TEST_SUITES = [
    'testing/integration/api/api-health.test.js',
    'testing/integration/api/api-keystone-validate.test.js',
    'testing/integration/api/api-ec-validate.test.js',
    'testing/integration/api/api-ec-adapt.test.js',
    'testing/integration/api/api-render.test.js',
    'testing/integration/api/api-security-hardening.test.js'
];

function normalizeBaseUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
        throw new Error('Missing target API base URL.');
    }
    const trimmed = rawUrl.trim().replace(/\/+$/, '');
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        throw new Error(`Invalid target URL '${rawUrl}'. Expected an http:// or https:// base URL.`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`Unsupported URL protocol '${parsed.protocol}' in '${rawUrl}'. Expected http: or https:.`);
    }
    return trimmed;
}

function printUsage() {
    console.log(`
Usage:
  node scripts/test-remote-api.mjs <baseUrl> [extra Jest flags...]
  node scripts/test-remote-api.mjs --url=<baseUrl> [extra Jest flags...]

Examples:
  node scripts/test-remote-api.mjs https://dpp-keystone-api-staging-603578230716.europe-west1.run.app
  node scripts/test-remote-api.mjs https://api.dpp-keystone.org -- -t "Feature 1"

Environment wrapper scripts:
  node scripts/test-remote-api-test.mjs   (https://dpp-keystone-api-staging-603578230716.europe-west1.run.app)
  node scripts/test-remote-api-prod.mjs   (https://api.dpp-keystone.org)
`.trim());
}

function parseCliArgs(argv) {
    let url = null;
    const extraJestArgs = [];

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') {
            return { help: true, url: null, extraJestArgs: [] };
        }
        if (arg === '--') {
            extraJestArgs.push(...argv.slice(i + 1));
            break;
        }
        if (arg.startsWith('--url=')) {
            url = arg.slice('--url='.length);
        } else if (arg === '--url') {
            url = argv[i + 1] || null;
            i++;
        } else if (!url && /^https?:\/\//i.test(arg)) {
            url = arg;
        } else {
            extraJestArgs.push(arg);
        }
    }

    if (!url && process.env.API_BASE_URL) {
        url = process.env.API_BASE_URL;
    }

    return { help: false, url, extraJestArgs };
}

/**
 * Performs an upfront /health preflight check (absorbing any cold start) and runs all
 * remote-compatible API integration Jest suites against `rawBaseUrl`.
 *
 * @param {string} rawBaseUrl Target API server base URL (e.g., https://api.dpp-keystone.org)
 * @param {string[]} [extraJestArgs=[]] Optional extra CLI arguments forwarded to Jest
 * @returns {Promise<number>} Process exit code (0 on full pass)
 */
export async function runRemoteApiTests(rawBaseUrl, extraJestArgs = []) {
    const baseUrl = normalizeBaseUrl(rawBaseUrl);

    console.log(`\n[Remote API Tests] Target: ${baseUrl}`);
    console.log('[Remote API Tests] Checking /health endpoint (absorbing cold start if scaled to zero)...');

    const healthStart = Date.now();
    try {
        const resp = await fetch(`${baseUrl}/health`, {
            signal: AbortSignal.timeout(20_000)
        });
        const elapsedMs = Date.now() - healthStart;
        if (!resp.ok) {
            console.error(`[Remote API Tests] Preflight GET ${baseUrl}/health failed with HTTP ${resp.status} (${elapsedMs}ms).`);
            return 1;
        }
        const body = await resp.json().catch(() => ({}));
        console.log(`[Remote API Tests] Health OK (${resp.status}, status="${body.status || 'unknown'}", ${elapsedMs}ms).`);
    } catch (err) {
        console.error(`[Remote API Tests] Could not reach ${baseUrl}/health: ${err.message}`);
        console.error('[Remote API Tests] Verify the deployment URL and DNS mapping before re-running.');
        return 1;
    }

    console.log(`[Remote API Tests] Running ${REMOTE_API_TEST_SUITES.length} integration suites against ${baseUrl}...\n`);

    const jestArgs = [
        '--experimental-vm-modules',
        JEST_BIN,
        '--runInBand',
        '--testTimeout=30000',
        ...REMOTE_API_TEST_SUITES,
        ...extraJestArgs
    ];

    const result = spawnSync(process.execPath, jestArgs, {
        cwd: TESTING_DIR,
        stdio: 'inherit',
        env: {
            ...process.env,
            API_BASE_URL: baseUrl
        }
    });

    if (result.error) {
        console.error('[Remote API Tests] Failed to execute Jest:', result.error.message);
        return 1;
    }

    return result.status ?? 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
    const { help, url, extraJestArgs } = parseCliArgs(process.argv.slice(2));
    if (help) {
        printUsage();
        process.exit(0);
    }
    if (!url) {
        console.error('Error: Please provide the target API server base URL.\n');
        printUsage();
        process.exit(1);
    }

    runRemoteApiTests(url, extraJestArgs)
        .then((exitCode) => process.exit(exitCode))
        .catch((err) => {
            console.error(`[Remote API Tests] Error: ${err.message}`);
            process.exit(1);
        });
}
