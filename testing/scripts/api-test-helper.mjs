import { createServer } from '../../api/src/server.js';

/**
 * Returns the normalized remote API base URL when `API_BASE_URL` is set,
 * or `null` when tests should run against an ephemeral local server.
 * @returns {string | null}
 */
export function getRemoteApiBaseUrl() {
    const raw = process.env.API_BASE_URL;
    if (!raw || !raw.trim()) {
        return null;
    }

    const trimmed = raw.trim().replace(/\/+$/, '');
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        throw new Error(`Invalid API_BASE_URL '${raw}': must be a valid http:// or https:// URL.`);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`Invalid API_BASE_URL '${raw}': protocol must be http: or https:.`);
    }

    return trimmed;
}

/**
 * Indicates whether API integration tests are targeting a live remote deployment
 * instead of an ephemeral in-process HTTP server.
 * @returns {boolean}
 */
export function isRemoteApiTarget() {
    return getRemoteApiBaseUrl() !== null;
}

/**
 * Starts the native API server on an ephemeral port for testing, OR returns a
 * handle pointing at `process.env.API_BASE_URL` when running remote integration tests.
 * @returns {Promise<{ server: import('http').Server | null, baseUrl: string, isRemote: boolean, close: () => Promise<void> }>}
 */
export async function startTestServer() {
    const remoteBaseUrl = getRemoteApiBaseUrl();
    if (remoteBaseUrl) {
        return {
            server: null,
            baseUrl: remoteBaseUrl,
            isRemote: true,
            close: async () => {}
        };
    }

    const server = createServer();

    await new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            resolve();
        });
    });

    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    const close = () => {
        return new Promise((resolve, reject) => {
            server.close((err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    };

    return { server, baseUrl, isRemote: false, close };
}
