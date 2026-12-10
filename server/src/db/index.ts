import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import dotenv from 'dotenv';
import { createInMemoryDrizzleDb } from './mockDb';

dotenv.config();

type DrizzleDb = NodePgDatabase;

export interface MockSeedAdmin {
    id: number;
    username: string;
    isSuperadmin: boolean;
}

export const MOCK_SEED_ADMINS: MockSeedAdmin[] = [
    { id: 1, username: 'bhagyeshgmagar007@gmail.com', isSuperadmin: true },
    { id: 2, username: 'nsspo@email.com',             isSuperadmin: false },
    { id: 3, username: 'website@email.com',           isSuperadmin: false },
];

const resolveSslConfig = (connectionString: string) => {
    const sslMode = (process.env.DB_SSL || '').toLowerCase();
    if (sslMode === 'false' || sslMode === 'disable') return false;
    if (sslMode === 'true' || sslMode === 'require') return { rejectUnauthorized: false };
    // Auto-enable TLS for remote/cloud PostgreSQL hosts (Neon, Supabase, Render, Aiven)
    const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/i.test(connectionString);
    return isLocal ? false : { rejectUnauthorized: false };
};

let pool: Pool | null = null;
let db: DrizzleDb;
let isMockDb = false;

const databaseUrl = process.env.DATABASE_URL?.trim();

if (databaseUrl) {
    try {
        pool = new Pool({
            connectionString: databaseUrl,
            ssl: resolveSslConfig(databaseUrl),
            // Tuned default (10) works cleanly with free-tier Neon/Supabase poolers
            max: parseInt(process.env.DB_POOL_MAX || '10', 10),
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 10_000,
        });

        pool.on('error', (err) => {
            console.error('[db] Unexpected idle PostgreSQL client error:', err.message);
        });

        db = drizzle({ client: pool });
    } catch (err) {
        console.warn('[db] PostgreSQL initialization failed — falling back to in-memory preview DB:', err);
        db = createInMemoryDrizzleDb() as DrizzleDb;
        isMockDb = true;
    }
} else {
    console.warn('[db] DATABASE_URL not set — using in-memory preview DB');
    db = createInMemoryDrizzleDb() as DrizzleDb;
    isMockDb = true;
}

export const checkDbConnection = async (): Promise<'postgres' | 'memory' | 'error'> => {
    if (isMockDb || !pool) return 'memory';
    try {
        await pool.query('SELECT 1');
        return 'postgres';
    } catch {
        return 'error';
    }
};

export const closeDbPool = async (): Promise<void> => {
    if (pool) {
        await pool.end();
        pool = null;
    }
};

export { db, pool, isMockDb };
