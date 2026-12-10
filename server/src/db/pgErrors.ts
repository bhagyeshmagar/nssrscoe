import { sql } from 'drizzle-orm';

/**
 * Extracts a PostgreSQL SQLSTATE error code from either the top-level error
 * or Drizzle's wrapped `err.cause`.
 */
export const getPgErrorCode = (err: unknown): string | undefined => {
    if (!err || typeof err !== 'object') return undefined;
    const e = err as { code?: string; cause?: { code?: string } };
    return e.code ?? e.cause?.code;
};

/** PostgreSQL unique_violation (23505) */
export const isPgUniqueViolation = (err: unknown): boolean => {
    const code = getPgErrorCode(err);
    return code === '23505' || String(err).includes('duplicate key value violates unique constraint');
};

/** PostgreSQL foreign_key_violation (23503) */
export const isPgForeignKeyViolation = (err: unknown): boolean => {
    const code = getPgErrorCode(err);
    return code === '23503' || String(err).includes('violates foreign key constraint');
};

/**
 * Acquires a transaction-scoped exclusive PostgreSQL advisory lock keyed by a
 * logical resource string (e.g. `'AY_ACTIVATE'`, `'AY_CAP_1'`).
 * Automatically released when the enclosing transaction commits or rolls back.
 */
export const acquireAdvisoryLock = async (
    tx: { execute: (query: any) => Promise<any> },
    resourceKey: string,
): Promise<void> => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${resourceKey}))`);
};
