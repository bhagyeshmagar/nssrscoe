import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

let loaded = false;

/**
 * Load environment variables in priority order without overriding variables
 * already provided by the host runtime (Render, CI, Docker, Vitest, neon-env).
 *
 * Precedence (highest -> lowest):
 *   1. Existing process.env
 *   2. server/.env.local
 *   3. <repo-root>/.env.local  (written by `neon init` / `neon deploy` / `neon env pull`)
 *   4. server/.env
 *   5. <repo-root>/.env
 */
export const loadEnv = (): void => {
    if (loaded) return;
    loaded = true;

    const serverRoot = path.resolve(__dirname, '../..');
    const repoRoot = path.resolve(__dirname, '../../..');

    const candidates = [
        path.join(serverRoot, '.env.local'),
        path.join(repoRoot, '.env.local'),
        path.join(serverRoot, '.env'),
        path.join(repoRoot, '.env'),
    ];

    for (const filePath of candidates) {
        if (fs.existsSync(filePath)) {
            dotenv.config({ path: filePath, quiet: true });
        }
    }
};

loadEnv();
