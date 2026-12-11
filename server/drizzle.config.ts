import './src/config/env';
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
    schema: './src/db/schema.ts',
    out: './drizzle',
    dialect: 'postgresql',
    dbCredentials: {
        // Neon best practice: run schema migrations/push over direct unpooled URL, not PgBouncer pooler
        url:
            process.env.DATABASE_URL_UNPOOLED ||
            process.env.DATABASE_URL ||
            'postgresql://postgres:postgres@localhost:5432/nss_db',
    },
});
