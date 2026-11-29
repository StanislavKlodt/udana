export const workTables = [
  'members', 'projects', 'sections', 'tasks', 'task_projects', 'comments',
  'events', 'inbox', 'portfolios', 'portfolio_projects', 'accounts',
  'auth_settings', 'auth_sessions', 'login_limits', 'asana_member_map',
  'asana_sources', 'asana_attachments',
  'task_extras', 'task_dependencies', 'task_reactions', 'task_files', 'comment_formats',
  'comment_states', 'comment_revisions',
] as const;

type Row = Record<string, unknown>;
export type Query = (sql: string, values: unknown[]) => Promise<{rows: Row[]; rowCount: number | null}>;
export type Transaction = <T>(run: (query: Query) => Promise<T>) => Promise<T>;

// Only SQL authored by our server reaches this adapter. Values remain bound.
export function postgresQuery(sql: string) {
  let parameter = 0;
  const segments = sql.split(/('(?:''|[^'])*')/g);
  return segments.map((part, index) => {
    if (index % 2) return part;
    return part.replace(/\?/g, () => `$${++parameter}`).replace(
      new RegExp(`\\b(FROM|JOIN|INTO|UPDATE)\\s+(${workTables.join('|')})\\b`, 'gi'),
      (_match, prefix, table) => `${prefix} work.${table.toLowerCase()}`,
    );
  }).join('');
}

function normalize(row: Row): Row {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => {
    // pg returns BIGINT/count(*) as strings; D1 returned safe JS integers.
    if (['n', 'expires', 'until', 'size'].includes(key) && typeof value === 'string' && /^-?\d+$/.test(value)) {
      const number = Number(value);
      if (!Number.isSafeInteger(number)) throw new Error('Unsafe database integer');
      return [key, number];
    }
    return [key, value];
  }));
}

class Statement {
  constructor(readonly sql: string, readonly query: Query, readonly values: unknown[] = []) {}
  bind(...values: unknown[]) { return new Statement(this.sql, this.query, values); }
  async execute(query = this.query) {
    const result = await query(postgresQuery(this.sql), this.values);
    return {results: result.rows.map(normalize), meta: {changes: result.rowCount ?? 0}};
  }
  async first<T = Row>(): Promise<T | null> {
    return ((await this.execute()).results[0] as T | undefined) ?? null;
  }
  async all<T = Row>() {
    const result = await this.execute();
    return {...result, results: result.results as T[]};
  }
  run() { return this.execute(); }
}

export function createDatabase(query: Query, transaction: Transaction) {
  return {
    transaction,
    prepare(sql: string) { return new Statement(sql, query); },
    async readBatch(statements: Statement[]) {
      if (!statements.length) return [];
      const values: unknown[] = [];
      const selects = statements.map((statement, index) => {
        if (!/^\s*SELECT\b/i.test(statement.sql) || statement.sql.includes(';')) {
          throw new Error('readBatch accepts only single SELECT statements');
        }
        const offset = values.length;
        const sql = postgresQuery(statement.sql).split(/('(?:''|[^'])*')/g)
          .map((part, i) => i % 2 ? part : part.replace(/\$(\d+)/g, (_match, n) => '$' + (Number(n) + offset))).join('');
        values.push(...statement.values);
        return `COALESCE((SELECT jsonb_agg(work_row) FROM (${sql}) work_row), '[]'::jsonb) AS batch_${index}`;
      });
      // One network trip and one PostgreSQL statement snapshot for all reads.
      const result = await query('SELECT ' + selects.join(', '), values);
      return statements.map((_statement, index) => ({
        results: (result.rows[0]['batch_' + index] as Row[]).map(normalize),
        meta: {changes: 0},
      }));
    },
    batch(statements: Statement[]) {
      return transaction(async execute => {
        const results = [];
        for (const statement of statements) results.push(await statement.execute(execute));
        return results;
      });
    },
  };
}
