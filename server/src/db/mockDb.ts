import fs from 'fs';
import os from 'os';
import path from 'path';
import { getTableName, getTableColumns, is } from 'drizzle-orm';
import { SQL, StringChunk, Param } from 'drizzle-orm/sql';
import { Column } from 'drizzle-orm/column';
import { Table } from 'drizzle-orm/table';
import bcrypt from 'bcryptjs';
import * as schema from './schema';

type Row = Record<string, any>;

interface JoinSpec {
    type: 'left' | 'inner';
    table: any;
    tableName: string;
    on: any;
}

interface ContextRow {
    primaryTable: string;
    byTable: Record<string, Row | null>;
}

const getColKeyMap = (table: any): Map<string, string> => {
    const map = new Map<string, string>();
    try {
        const cols = getTableColumns(table);
        for (const [jsKey, col] of Object.entries(cols)) {
            map.set((col as any).name, jsKey);
            map.set(jsKey, jsKey);
        }
    } catch {
        // Not a Drizzle table
    }
    return map;
};

const colTableName = (col: any): string | null => {
    try {
        if (col?.table) return getTableName(col.table);
    } catch {
        // ignore
    }
    return null;
};

const colJsKey = (col: any): string => {
    if (!col) return '';
    if (col.table) {
        const map = getColKeyMap(col.table);
        const mapped = map.get(col.name);
        if (mapped) return mapped;
    }
    return col.name || '';
};

const isDrizzleColumn = (val: unknown): val is Column => {
    try {
        return is(val as any, Column);
    } catch {
        return Boolean(val && typeof val === 'object' && 'name' in (val as any) && 'table' in (val as any));
    }
};

const isDrizzleTable = (val: unknown): val is Table => {
    try {
        return is(val as any, Table);
    } catch {
        return false;
    }
};

const isDrizzleSQL = (val: unknown): val is SQL => {
    try {
        return is(val as any, SQL);
    } catch {
        return Boolean(val && typeof val === 'object' && Array.isArray((val as any).queryChunks));
    }
};

const isStringChunk = (val: unknown): val is StringChunk => {
    try {
        return is(val as any, StringChunk);
    } catch {
        return Boolean(val && typeof val === 'object' && 'value' in (val as any) && (typeof (val as any).value === 'string' || Array.isArray((val as any).value)));
    }
};

const stringChunkText = (chunk: StringChunk): string => {
    const v: unknown = (chunk as any).value;
    if (Array.isArray(v)) return v.join('');
    return typeof v === 'string' ? v : String(v ?? '');
};

const isParam = (val: unknown): val is Param => {
    try {
        return is(val as any, Param);
    } catch {
        return Boolean(val && typeof val === 'object' && 'value' in (val as any) && 'encoder' in (val as any));
    }
};

const readColumnValue = (ctx: ContextRow, col: any): any => {
    const tName = colTableName(col);
    const key = colJsKey(col);
    if (tName && tName in ctx.byTable) {
        const row = ctx.byTable[tName];
        return row ? row[key] : null;
    }
    const primary = ctx.byTable[ctx.primaryTable];
    if (primary && key in primary) return primary[key];
    for (const row of Object.values(ctx.byTable)) {
        if (row && key in row) return row[key];
    }
    return undefined;
};

const normalizeComparable = (val: any): any => {
    if (val instanceof Date) return val.getTime();
    return val;
};

const flattenChunks = (chunks: any[]): any[] => {
    const out: any[] = [];
    for (const c of chunks) {
        if (c === undefined || c === null) continue;
        if (isStringChunk(c)) {
            const text = stringChunkText(c);
            if (text.length > 0) out.push({ kind: 'str', text });
        } else if (isDrizzleColumn(c)) {
            out.push({ kind: 'col', col: c });
        } else if (isParam(c)) {
            out.push({ kind: 'val', val: c.value });
        } else if (isDrizzleSQL(c)) {
            out.push({ kind: 'sql', sql: c });
        } else if (Array.isArray(c)) {
            out.push({ kind: 'arr', vals: c.map(item => (isParam(item) ? item.value : item)) });
        } else {
            out.push({ kind: 'val', val: c });
        }
    }
    return out;
};

const evalCondition = (expr: any, ctx: ContextRow): boolean => {
    if (!expr) return true;
    if (!isDrizzleSQL(expr)) return true;

    const tokens = flattenChunks(expr.queryChunks || []);
    if (tokens.length === 0) return true;

    // Strip outer wrapping parentheses if matching
    let inner = tokens;
    if (
        inner.length >= 2 &&
        inner[0].kind === 'str' && inner[0].text.trim() === '(' &&
        inner[inner.length - 1].kind === 'str' && inner[inner.length - 1].text.trim() === ')'
    ) {
        inner = inner.slice(1, -1);
    }

    // Check top-level OR
    const orParts: any[][] = [];
    let current: any[] = [];
    for (const tok of inner) {
        if (tok.kind === 'str' && /^\s*or\s*$/i.test(tok.text)) {
            orParts.push(current);
            current = [];
        } else {
            current.push(tok);
        }
    }
    if (orParts.length > 0) {
        orParts.push(current);
        return orParts.some(part => evalTokenList(part, ctx));
    }

    // Check top-level AND
    const andParts: any[][] = [];
    current = [];
    for (const tok of inner) {
        if (tok.kind === 'str' && /^\s*and\s*$/i.test(tok.text)) {
            andParts.push(current);
            current = [];
        } else {
            current.push(tok);
        }
    }
    if (andParts.length > 0) {
        andParts.push(current);
        return andParts.every(part => evalTokenList(part, ctx));
    }

    return evalTokenList(inner, ctx);
};

const evalTokenList = (tokens: any[], ctx: ContextRow): boolean => {
    const clean = tokens.filter(t => !(t.kind === 'str' && t.text.trim() === ''));
    if (clean.length === 0) return true;

    // Single nested SQL
    if (clean.length === 1 && clean[0].kind === 'sql') {
        return evalCondition(clean[0].sql, ctx);
    }

    // NOT (expr)
    if (clean[0].kind === 'str' && /^not\b/i.test(clean[0].text.trim())) {
        const rest = clean.slice(1).filter(t => !(t.kind === 'str' && (t.text.trim() === '(' || t.text.trim() === ')')));
        return !evalTokenList(rest, ctx);
    }

    // Find column on left side
    const leftIdx = clean.findIndex(t => t.kind === 'col');
    if (leftIdx === -1) {
        // Recurse if there's a single SQL inside parentheses
        const sqlTok = clean.find(t => t.kind === 'sql');
        if (sqlTok) return evalCondition(sqlTok.sql, ctx);
        return true;
    }

    const leftVal = readColumnValue(ctx, clean[leftIdx].col);
    const rest = clean.slice(leftIdx + 1);
    const opStr = rest
        .filter(t => t.kind === 'str')
        .map(t => t.text.trim().toLowerCase())
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (opStr.includes('is not null')) {
        return leftVal !== null && leftVal !== undefined;
    }
    if (opStr.includes('is null')) {
        return leftVal === null || leftVal === undefined;
    }

    // Extract right-hand value(s)
    const rhsItems = rest.filter(t => t.kind === 'val' || t.kind === 'col' || t.kind === 'arr');
    const getRhsVal = (item: any) => {
        if (!item) return undefined;
        if (item.kind === 'col') return readColumnValue(ctx, item.col);
        if (item.kind === 'val') return item.val;
        if (item.kind === 'arr') return item.vals;
        return undefined;
    };

    if (opStr.includes('not in')) {
        const vals = rhsItems.flatMap(i => {
            const v = getRhsVal(i);
            return Array.isArray(v) ? v : [v];
        });
        return !vals.some(v => normalizeComparable(v) === normalizeComparable(leftVal));
    }
    if (/\bin\b/.test(opStr)) {
        const vals = rhsItems.flatMap(i => {
            const v = getRhsVal(i);
            return Array.isArray(v) ? v : [v];
        });
        return vals.some(v => normalizeComparable(v) === normalizeComparable(leftVal));
    }

    const rightVal = getRhsVal(rhsItems[0]);

    if (opStr.includes('like')) {
        const pattern = String(rightVal ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
        return new RegExp(`^${pattern}$`, 'i').test(String(leftVal ?? ''));
    }
    if (opStr === '<>' || opStr === '!=') {
        return normalizeComparable(leftVal) !== normalizeComparable(rightVal);
    }
    if (opStr === '>=') {
        return normalizeComparable(leftVal) >= normalizeComparable(rightVal);
    }
    if (opStr === '<=') {
        return normalizeComparable(leftVal) <= normalizeComparable(rightVal);
    }
    if (opStr === '>') {
        return normalizeComparable(leftVal) > normalizeComparable(rightVal);
    }
    if (opStr === '<') {
        return normalizeComparable(leftVal) < normalizeComparable(rightVal);
    }
    if (opStr === '=' || opStr.includes('=')) {
        return normalizeComparable(leftVal) === normalizeComparable(rightVal);
    }

    return true;
};

const sqlToText = (expr: any): string => {
    if (!isDrizzleSQL(expr)) return '';
    return (expr.queryChunks || [])
        .map((c: any) => {
            if (isStringChunk(c)) return stringChunkText(c);
            if (isDrizzleColumn(c)) return c.name;
            if (isDrizzleSQL(c)) return sqlToText(c);
            return '';
        })
        .join('')
        .toLowerCase();
};

const isAliasedSQL = (val: unknown): val is { sql: SQL; fieldAlias: string } =>
    Boolean(val && typeof val === 'object' && 'fieldAlias' in (val as any) && 'sql' in (val as any) && isDrizzleSQL((val as any).sql));

const unwrapSQL = (val: unknown): SQL | null => {
    if (isDrizzleSQL(val)) return val;
    if (isAliasedSQL(val)) return val.sql;
    return null;
};

const isAggregateProjection = (projection: Record<string, any> | undefined): boolean => {
    if (!projection || typeof projection !== 'object') return false;
    const vals = Object.values(projection);
    if (vals.length === 0) return false;
    return vals.every(v => {
        const sqlObj = unwrapSQL(v);
        if (!sqlObj) return false;
        const txt = sqlToText(sqlObj);
        return txt.includes('count(') || txt.includes('sum(') || txt.includes('avg(') || txt.includes('min(') || txt.includes('max(');
    });
};

const evaluateSqlField = (expr: any, ctx: ContextRow, allRows: ContextRow[], isAgg = false): any => {
    const sqlObj = unwrapSQL(expr);
    if (!sqlObj) return null;
    const txt = sqlToText(sqlObj).trim();
    if (txt === "'event'") return 'event';
    if (txt === "'meeting'") return 'meeting';
    if (txt.includes('attendance_records')) {
        return 0;
    }
    if (txt.includes('count(')) {
        return isAgg ? allRows.length : 0;
    }
    if (txt.includes("'upcoming'") && txt.includes("'past'")) {
        const primary = ctx.byTable[ctx.primaryTable];
        if (primary?.date) {
            const eventDay = new Date(primary.date);
            eventDay.setHours(0, 0, 0, 0);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            if (eventDay > today) return 'upcoming';
            if (eventDay.getTime() === today.getTime()) return 'today';
            return 'past';
        }
        return 'upcoming';
    }
    if (txt.includes('events.image_url') || txt.includes('event_images')) {
        const primary = ctx.byTable[ctx.primaryTable];
        return primary?.imageUrl || null;
    }
    return null;
};

const projectRow = (projection: any, ctx: ContextRow, allRows: ContextRow[], isAgg = false): any => {
    if (!projection) {
        const primary = ctx.byTable[ctx.primaryTable];
        return primary ? { ...primary } : {};
    }
    const result: Record<string, any> = {};
    for (const [key, spec] of Object.entries(projection)) {
        if (isDrizzleColumn(spec)) {
            result[key] = readColumnValue(ctx, spec);
        } else if (isDrizzleTable(spec)) {
            const tName = getTableName(spec);
            result[key] = ctx.byTable[tName] ? { ...ctx.byTable[tName] } : null;
        } else if (isDrizzleSQL(spec) || isAliasedSQL(spec)) {
            result[key] = evaluateSqlField(spec, ctx, allRows, isAgg);
        } else if (spec && typeof spec === 'object') {
            result[key] = projectRow(spec, ctx, allRows, isAgg);
        } else {
            result[key] = spec;
        }
    }
    return result;
};

const sortContexts = (contexts: ContextRow[], orderSpecs: any[]): ContextRow[] => {
    if (!orderSpecs || orderSpecs.length === 0) return contexts;
    const copy = [...contexts];
    copy.sort((a, b) => {
        for (const spec of orderSpecs) {
            let col: any = null;
            let desc = false;
            if (isDrizzleColumn(spec)) {
                col = spec;
            } else if (isDrizzleSQL(spec)) {
                const tokens = flattenChunks(spec.queryChunks || []);
                const colTok = tokens.find(t => t.kind === 'col');
                col = colTok?.col ?? null;
                desc = tokens.some(t => t.kind === 'str' && /\bdesc\b/i.test(t.text));
            }
            if (!col) continue;
            const va = normalizeComparable(readColumnValue(a, col));
            const vb = normalizeComparable(readColumnValue(b, col));
            if (va === vb) continue;
            if (va === null || va === undefined) return desc ? 1 : -1;
            if (vb === null || vb === undefined) return desc ? -1 : 1;
            const cmp = va < vb ? -1 : 1;
            return desc ? -cmp : cmp;
        }
        return 0;
    });
    return copy;
};

const MOCK_DB_FILE = path.join(os.tmpdir(), 'nss-rscoe-mock-db.json');
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

export const createInMemoryDrizzleDb = () => {
    const store = new Map<string, Row[]>();
    const counters = new Map<string, number>();
    let loading = false;

    const persist = () => {
        if (loading) return;
        try {
            const payload = {
                tables: Object.fromEntries(store.entries()),
                counters: Object.fromEntries(counters.entries()),
            };
            fs.writeFileSync(MOCK_DB_FILE, JSON.stringify(payload), 'utf8');
        } catch {
            // Ignore write errors in read-only environments
        }
    };

    const hydrateDates = (row: Row): Row => {
        const out: Row = {};
        for (const [k, v] of Object.entries(row)) {
            if (typeof v === 'string' && ISO_DATE_RE.test(v)) {
                out[k] = new Date(v);
            } else {
                out[k] = v;
            }
        }
        return out;
    };

    const loadPersisted = () => {
        try {
            if (!fs.existsSync(MOCK_DB_FILE)) return;
            loading = true;
            const raw = JSON.parse(fs.readFileSync(MOCK_DB_FILE, 'utf8'));
            if (raw?.tables && typeof raw.tables === 'object') {
                for (const [tName, rows] of Object.entries(raw.tables)) {
                    if (Array.isArray(rows)) {
                        store.set(tName, rows.map(r => hydrateDates(r as Row)));
                    }
                }
            }
            if (raw?.counters && typeof raw.counters === 'object') {
                for (const [tName, countVal] of Object.entries(raw.counters)) {
                    if (typeof countVal === 'number') counters.set(tName, countVal);
                }
            }
        } catch {
            // Ignore corrupt/missing cache file and re-seed cleanly
        } finally {
            loading = false;
        }
    };

    loadPersisted();

    const getTableRows = (tableName: string): Row[] => {
        if (!store.has(tableName)) store.set(tableName, []);
        return store.get(tableName)!;
    };

    const nextId = (tableName: string): number => {
        const next = (counters.get(tableName) || 0) + 1;
        counters.set(tableName, next);
        return next;
    };

    const insertIntoTable = (table: any, rawValues: Row | Row[]): Row[] => {
        const tableName = getTableName(table);
        const rows = getTableRows(tableName);
        const cols = getTableColumns(table);
        const items = Array.isArray(rawValues) ? rawValues : [rawValues];
        const inserted: Row[] = [];

        for (const raw of items) {
            const record: Row = { ...raw };

            for (const [jsKey, col] of Object.entries(cols)) {
                const c = col as any;
                const isIdentityId = jsKey === 'id' || Boolean(c.autoIncrement) || (Boolean(c.primary) && (c.dataType === 'number' || c.columnType === 'PgSerial' || c.columnType === 'PgInteger'));
                if (record[jsKey] === undefined) {
                    if (isIdentityId) {
                        record[jsKey] = nextId(tableName);
                    } else if (c.hasDefault) {
                        if (c.default !== undefined && typeof c.default !== 'object') {
                            record[jsKey] = c.default;
                        } else if (jsKey.endsWith('At')) {
                            record[jsKey] = new Date();
                        } else {
                            record[jsKey] = null;
                        }
                    } else {
                        record[jsKey] = null;
                    }
                } else if (isIdentityId && typeof record[jsKey] === 'number') {
                    const current = counters.get(tableName) || 0;
                    if (record[jsKey] > current) counters.set(tableName, record[jsKey]);
                }

                // Enforce column-level unique constraints (e.g. AY label, volunteer email, admin username)
                if (c.isUnique && record[jsKey] !== null && record[jsKey] !== undefined) {
                    const dup = rows.find(r => normalizeComparable(r[jsKey]) === normalizeComparable(record[jsKey]));
                    if (dup) {
                        const err: any = new Error(`duplicate key value violates unique constraint on ${tableName}.${jsKey}`);
                        err.code = '23505';
                        throw err;
                    }
                }
            }

            rows.push(record);
            inserted.push({ ...record });
        }

        persist();
        return inserted;
    };

    // Seed initial data matching server/src/scripts/seedAll.ts if tables are empty
    const defaultPassword = process.env.DEFAULT_SEED_PASSWORD || 'changeme';
    const defaultHash = bcrypt.hashSync(defaultPassword, 4);

    if (getTableRows(getTableName(schema.admins)).length === 0) {
        insertIntoTable(schema.admins, [
            { username: 'bhagyeshgmagar007@gmail.com', passwordHash: defaultHash, isSuperadmin: true },
            { username: 'nsspo@email.com',             passwordHash: defaultHash, isSuperadmin: false },
            { username: 'website@email.com',           passwordHash: defaultHash, isSuperadmin: false },
        ]);
    }

    if (getTableRows(getTableName(schema.academicYears)).length === 0) {
        insertIntoTable(schema.academicYears, [
            {
                label: '2025-26',
                startDate: new Date('2025-06-01'),
                endDate: new Date('2026-05-31'),
                volunteerCap: 100,
                isCurrent: true,
                isLocked: false,
                isArchived: false,
            },
        ]);
    }

    if (getTableRows(getTableName(schema.coreTeamRoles)).length === 0) {
        insertIntoTable(schema.coreTeamRoles, [
            { name: 'Principal', code: 'principal', roleType: 'institution', category: 'Institute Officers', isUniquePerAy: true, displayOrder: 1 },
            { name: 'NSS Program Officer', code: 'nss_program_officer', roleType: 'institution', category: 'Institute Officers', isUniquePerAy: true, displayOrder: 2 },
            { name: 'Boys Representative', code: 'boys_representative', roleType: 'student', category: 'NSS Representatives', isUniquePerAy: true, displayOrder: 3 },
            { name: 'Girls Representative', code: 'girls_representative', roleType: 'student', category: 'NSS Representatives', isUniquePerAy: true, displayOrder: 4 },
            { name: 'Computer Engineering', code: 'dept_coord_computer_engineering', roleType: 'student', category: 'Department Coordinators', isUniquePerAy: true, displayOrder: 10 },
            { name: 'Computer Science and Business Systems', code: 'dept_coord_csbs', roleType: 'student', category: 'Department Coordinators', isUniquePerAy: true, displayOrder: 11 },
            { name: 'Information Technology', code: 'dept_coord_information_technology', roleType: 'student', category: 'Department Coordinators', isUniquePerAy: true, displayOrder: 12 },
            { name: 'Electronics and Telecommunication', code: 'dept_coord_entc', roleType: 'student', category: 'Department Coordinators', isUniquePerAy: true, displayOrder: 13 },
            { name: 'Electrical Engineering', code: 'dept_coord_electrical', roleType: 'student', category: 'Department Coordinators', isUniquePerAy: true, displayOrder: 14 },
            { name: 'Automation and Robotics', code: 'dept_coord_automation', roleType: 'student', category: 'Department Coordinators', isUniquePerAy: true, displayOrder: 15 },
            { name: 'Mechanical Engineering', code: 'dept_coord_mechanical', roleType: 'student', category: 'Department Coordinators', isUniquePerAy: true, displayOrder: 16 },
            { name: 'Civil Engineering', code: 'dept_coord_civil', roleType: 'student', category: 'Department Coordinators', isUniquePerAy: true, displayOrder: 17 },
            { name: 'Bachelor of Computer Applications', code: 'dept_coord_bca', roleType: 'student', category: 'Department Coordinators', isUniquePerAy: true, displayOrder: 18 },
            { name: 'Technical Team Lead', code: 'portfolio_lead_technical', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 30 },
            { name: 'Event Management Team Lead', code: 'portfolio_lead_event_management', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 31 },
            { name: 'Social Media Team Lead', code: 'portfolio_lead_social_media', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 32 },
            { name: 'Cultural Team Lead', code: 'portfolio_lead_cultural', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 33 },
            { name: 'Graphics Team Lead', code: 'portfolio_lead_graphic_design', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 34 },
            { name: 'Documentation Team Lead', code: 'portfolio_lead_documentation', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 35 },
            { name: 'PR Team Lead', code: 'portfolio_lead_pr', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 36 },
            { name: 'Hospitality Team Lead', code: 'portfolio_lead_hospitality', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 37 },
            { name: 'Decoration Team Lead', code: 'portfolio_lead_decoration', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 38 },
            { name: 'Portfolio Lead - Website', code: 'portfolio_lead_website', roleType: 'student', category: 'Portfolio Leads', isUniquePerAy: true, displayOrder: 39 },
        ]);
    }

    const makeSelectBuilder = (projection?: Record<string, any>) => {
        let fromTable: any = null;
        const joins: JoinSpec[] = [];
        let whereExpr: any = null;
        let orderSpecs: any[] = [];
        let topN: number | null = null;
        let offsetN = 0;
        let fetchN: number | null = null;

        const execute = (): any[] => {
            if (!fromTable) return [];
            const primaryName = getTableName(fromTable);
            let contexts: ContextRow[] = getTableRows(primaryName).map(r => ({
                primaryTable: primaryName,
                byTable: { [primaryName]: r },
            }));

            for (const j of joins) {
                const rightRows = getTableRows(j.tableName);
                const nextContexts: ContextRow[] = [];
                for (const ctx of contexts) {
                    const matched = rightRows.filter(rr => {
                        const candidate: ContextRow = {
                            primaryTable: ctx.primaryTable,
                            byTable: { ...ctx.byTable, [j.tableName]: rr },
                        };
                        return evalCondition(j.on, candidate);
                    });
                    if (matched.length > 0) {
                        for (const m of matched) {
                            nextContexts.push({
                                primaryTable: ctx.primaryTable,
                                byTable: { ...ctx.byTable, [j.tableName]: m },
                            });
                        }
                    } else if (j.type === 'left') {
                        nextContexts.push({
                            primaryTable: ctx.primaryTable,
                            byTable: { ...ctx.byTable, [j.tableName]: null },
                        });
                    }
                }
                contexts = nextContexts;
            }

            if (whereExpr) {
                contexts = contexts.filter(ctx => evalCondition(whereExpr, ctx));
            }

            if (isAggregateProjection(projection)) {
                const dummyCtx: ContextRow = { primaryTable: primaryName, byTable: {} };
                return [projectRow(projection, dummyCtx, contexts, true)];
            }

            contexts = sortContexts(contexts, orderSpecs);

            const start = offsetN || 0;
            const limit = fetchN ?? topN;
            const sliced = limit !== null ? contexts.slice(start, start + limit) : contexts.slice(start);

            return sliced.map(ctx => projectRow(projection, ctx, sliced, false));
        };

        const builder: any = {
            from(table: any) { fromTable = table; return builder; },
            leftJoin(table: any, on: any) {
                joins.push({ type: 'left', table, tableName: getTableName(table), on });
                return builder;
            },
            innerJoin(table: any, on: any) {
                joins.push({ type: 'inner', table, tableName: getTableName(table), on });
                return builder;
            },
            where(expr: any) { whereExpr = expr; return builder; },
            orderBy(...specs: any[]) { orderSpecs = specs; return builder; },
            groupBy() { return builder; },
            having() { return builder; },
            top(n: number) { topN = n; return builder; },
            limit(n: number) { fetchN = n; return builder; },
            offset(n: number) { offsetN = n; return builder; },
            fetch(n: number) { fetchN = n; return builder; },
            $dynamic() { return builder; },
            then(resolve: (v: any) => any, reject?: (e: any) => any) {
                try {
                    return Promise.resolve(execute()).then(resolve, reject);
                } catch (err) {
                    return Promise.reject(err).then(resolve, reject);
                }
            },
            catch(reject: (e: any) => any) {
                return Promise.resolve().then(execute).catch(reject);
            },
        };

        return builder;
    };

    const makeInsertBuilder = (table: any) => {
        let pendingValues: Row | Row[] | null = null;
        let executedResult: Row[] | null = null;

        const execute = (): Row[] => {
            if (executedResult !== null) return executedResult;
            if (!pendingValues) return [];
            executedResult = insertIntoTable(table, pendingValues);
            return executedResult;
        };

        const builder: any = {
            values(vals: Row | Row[]) { pendingValues = vals; return builder; },
            output() { return builder; },
            returning() { return builder; },
            then(resolve: (v: any) => any, reject?: (e: any) => any) {
                try {
                    return Promise.resolve(execute()).then(resolve, reject);
                } catch (err) {
                    return Promise.reject(err).then(resolve, reject);
                }
            },
            catch(reject: (e: any) => any) {
                return Promise.resolve().then(execute).catch(reject);
            },
        };
        return builder;
    };

    const makeUpdateBuilder = (table: any) => {
        const tableName = getTableName(table);
        let patch: Row = {};
        let whereExpr: any = null;
        let executedResult: Row[] | null = null;

        const execute = (): Row[] => {
            if (executedResult !== null) return executedResult;
            const rows = getTableRows(tableName);
            const updated: Row[] = [];
            for (const row of rows) {
                const ctx: ContextRow = { primaryTable: tableName, byTable: { [tableName]: row } };
                if (!whereExpr || evalCondition(whereExpr, ctx)) {
                    for (const [k, v] of Object.entries(patch)) {
                        if (v !== undefined) row[k] = v;
                    }
                    updated.push({ ...row });
                }
            }
            if (updated.length > 0) persist();
            executedResult = updated;
            return updated;
        };

        const builder: any = {
            set(data: Row) { patch = data; return builder; },
            where(expr: any) { whereExpr = expr; return builder; },
            output() { return builder; },
            returning() { return builder; },
            then(resolve: (v: any) => any, reject?: (e: any) => any) {
                try {
                    return Promise.resolve(execute()).then(resolve, reject);
                } catch (err) {
                    return Promise.reject(err).then(resolve, reject);
                }
            },
            catch(reject: (e: any) => any) {
                return Promise.resolve().then(execute).catch(reject);
            },
        };
        return builder;
    };

    const makeDeleteBuilder = (table: any) => {
        const tableName = getTableName(table);
        let whereExpr: any = null;
        let executedResult: Row[] | null = null;

        const execute = (): Row[] => {
            if (executedResult !== null) return executedResult;
            const rows = getTableRows(tableName);
            const kept: Row[] = [];
            const deleted: Row[] = [];
            for (const row of rows) {
                const ctx: ContextRow = { primaryTable: tableName, byTable: { [tableName]: row } };
                if (!whereExpr || evalCondition(whereExpr, ctx)) {
                    deleted.push({ ...row });
                } else {
                    kept.push(row);
                }
            }
            store.set(tableName, kept);
            if (deleted.length > 0) persist();
            executedResult = deleted;
            return deleted;
        };

        const builder: any = {
            where(expr: any) { whereExpr = expr; return builder; },
            output() { return builder; },
            returning() { return builder; },
            then(resolve: (v: any) => any, reject?: (e: any) => any) {
                try {
                    return Promise.resolve(execute()).then(resolve, reject);
                } catch (err) {
                    return Promise.reject(err).then(resolve, reject);
                }
            },
            catch(reject: (e: any) => any) {
                return Promise.resolve().then(execute).catch(reject);
            },
        };
        return builder;
    };

    const mockDb: any = {
        select: (projection?: Record<string, any>) => makeSelectBuilder(projection),
        selectDistinct: (projection?: Record<string, any>) => makeSelectBuilder(projection),
        insert: (table: any) => makeInsertBuilder(table),
        update: (table: any) => makeUpdateBuilder(table),
        delete: (table: any) => makeDeleteBuilder(table),
        transaction: async (cb: (tx: any) => Promise<any>) => cb(mockDb),
        execute: async () => ({ rows: [], rowCount: 0 }),
        query: new Proxy({}, {
            get(_target, tableKey: string) {
                const tbl = (schema as any)[tableKey];
                const tName = tbl ? getTableName(tbl) : tableKey;
                return {
                    findMany: async () => getTableRows(tName).map(r => ({ ...r })),
                    findFirst: async () => {
                        const rows = getTableRows(tName);
                        return rows[0] ? { ...rows[0] } : undefined;
                    },
                };
            },
        }),
    };

    return mockDb;
};
