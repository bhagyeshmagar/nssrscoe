import '../config/env';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { db, closeDbPool } from '../db/index.js';

async function runMigrations() {
    const directUrl = process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim();
    const directPool = directUrl
        ? new Pool({
              connectionString: directUrl,
              ssl: /@(localhost|127\.0\.0\.1)(:|\/)/i.test(directUrl)
                  ? false
                  : { rejectUnauthorized: false },
          })
        : null;

    try {
        console.log('Connecting to PostgreSQL database...');
        console.log('Running migrations from ./drizzle...');
        const migrationDb = directPool ? drizzle({ client: directPool }) : db;
        await migrate(migrationDb, { migrationsFolder: './drizzle' });
        console.log('Migrations completed successfully!');
    } catch (error) {
        console.error('Migration failed:', error);
        process.exit(1);
    } finally {
        if (directPool) {
            await directPool.end();
        }
        await closeDbPool();
        process.exit(0);
    }
}

runMigrations();
