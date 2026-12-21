/**
 * Barreira para testes destrutivos. Só libera o banco criado por
 * provision-disposable-db.sh; qualquer dúvida interrompe o teste.
 */
export type DisposableTarget = {
  url: string;
  database: string;
  runId: string;
};

export type QueryRows = (sql: string) => Promise<ReadonlyArray<Record<string, unknown>>>;

const FORBIDDEN_DATABASES = ['blackstore', 'postgres', 'template0', 'template1'];

function refuse(reason: string): never {
  throw new Error(`Banco de teste recusado: ${reason}`);
}

/** Confere as variáveis de ambiente, sem conectar. */
export function readDisposableTarget(env: Record<string, string | undefined>): DisposableTarget {
  const { TEST_DATABASE_URL: url, TEST_DATABASE_RUN_ID: runId } = env;

  if (!url) refuse('TEST_DATABASE_URL ausente');
  if (!runId || !/^[0-9a-f]{16,32}$/.test(runId)) refuse('TEST_DATABASE_RUN_ID inválido');

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return refuse('URL inválida');
  }

  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) refuse('protocolo inesperado');
  if (!['127.0.0.1', 'localhost'].includes(parsed.hostname)) refuse('host não é local');
  // Parâmetros como ?host= trocam o destino real da conexão.
  if (parsed.search || parsed.hash) refuse('a URL não pode ter parâmetros');

  const database = parsed.pathname.slice(1);
  const expected = `bs_test_${runId}`;

  if (FORBIDDEN_DATABASES.includes(database)) refuse(`nome proibido: ${database}`);
  if (database !== expected) refuse(`o banco precisa se chamar ${expected}`);
  if (parsed.username !== expected) refuse('o usuário precisa ser exclusivo desta execução');
  if (!parsed.password) refuse('senha de teste ausente');
  if (env.TEST_DATABASE_CONFIRM !== `APAGAR ${expected}`) {
    refuse(`defina TEST_DATABASE_CONFIRM="APAGAR ${expected}"`);
  }

  return { url, database, runId };
}

/** Confere, na própria conexão, a identidade do banco e o marcador do laboratório. */
export async function assertDisposableConnection(query: QueryRows, target: DisposableTarget) {
  const [identity] = await query(
    `SELECT current_database()::text AS database, current_user::text AS username,
            session_user::text AS session_username, r.rolsuper, r.rolcreatedb, r.rolcreaterole,
            shobj_description(d.oid, 'pg_database') AS comment
       FROM pg_roles r, pg_database d
      WHERE r.rolname = current_user AND d.datname = current_database()`,
  );

  if (!identity) refuse('não foi possível identificar o banco conectado');
  if (identity.database !== target.database) refuse('o banco conectado é outro');
  if (identity.username !== target.database || identity.session_username !== target.database) {
    refuse('o usuário conectado é outro');
  }
  if (identity.rolsuper !== false || identity.rolcreatedb !== false) refuse('usuário privilegiado');
  if (identity.rolcreaterole !== false) refuse('usuário privilegiado');
  if (identity.comment !== `blackstore-disposable:${target.runId}`)
    refuse('banco sem identificação');

  // O marcador pertence ao provisionamento: o usuário de teste não pode criá-lo nem alterá-lo.
  const marker = await query(
    `SELECT m.run_id, m.database,
            pg_get_userbyid(c.relowner) = current_user AS owned,
            has_table_privilege(c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE') AS writable
       FROM lab_marker.disposable m, pg_class c
      WHERE c.oid = 'lab_marker.disposable'::regclass`,
  ).catch(() => refuse('marcador do laboratório ausente'));

  if (marker.length !== 1) refuse('marcador do laboratório ausente ou duplicado');
  const [row] = marker;
  if (row.run_id !== target.runId || row.database !== target.database) {
    refuse('marcador de outra execução');
  }
  if (row.owned !== false || row.writable !== false) refuse('marcador alterável pelo teste');
}
