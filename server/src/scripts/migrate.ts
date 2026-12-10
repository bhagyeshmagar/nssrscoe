import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db, closeDbPool } from '../db/index.js';

async function runMigrations() {
    try {
        console.log('Connecting to PostgreSQL database...');
        console.log('Running migrations from ./drizzle...');
        await migrate(db, { migrationsFolder: './drizzle' });
        console.log('Migrations completed successfully!');
    } catch (error) {
        console.error('Migration failed:', error);
        process.exit(1);
    } finally {
        await closeDbPool();
        process.exit(0);
    }
}

runMigrations();
