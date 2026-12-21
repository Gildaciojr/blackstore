import { describe, expect, it } from '@jest/globals';

import {
  assertDisposableConnection,
  readDisposableTarget,
  type QueryRows,
} from '../../test/support/disposable-database';

const runId = '0123456789abcdef';
const name = `bs_test_${runId}`;
const env = {
  TEST_DATABASE_URL: `postgresql://${name}:segredo@127.0.0.1:5599/${name}`,
  TEST_DATABASE_RUN_ID: runId,
  TEST_DATABASE_CONFIRM: `APAGAR ${name}`,
};
const url = (value: string) => ({ ...env, TEST_DATABASE_URL: value });

describe('barreira do banco descartável', () => {
  it('aceita o alvo provisionado', () => {
    expect(readDisposableTarget(env)).toMatchObject({ database: name, runId });
  });

  it.each([
    ['banco blackstore', url(`postgresql://${name}:s@127.0.0.1:5599/blackstore`)],
    ['banco postgres', url(`postgresql://${name}:s@127.0.0.1:5599/postgres`)],
    ['outro banco local', url(`postgresql://${name}:s@127.0.0.1:5599/bs_audit`)],
    ['host remoto', url(`postgresql://${name}:s@db.example.com:5432/${name}`)],
    ['host trocado por parâmetro', url(`${env.TEST_DATABASE_URL}?host=db.example.com`)],
    ['usuário comum', url(`postgresql://blackstore:s@127.0.0.1:5599/${name}`)],
    ['sem senha', url(`postgresql://${name}@127.0.0.1:5599/${name}`)],
    ['sem identificação de execução', { ...env, TEST_DATABASE_RUN_ID: undefined }],
    ['sem confirmação', { ...env, TEST_DATABASE_CONFIRM: undefined }],
    ['confirmação de outro banco', { ...env, TEST_DATABASE_CONFIRM: 'APAGAR blackstore' }],
  ])('recusa %s', (_, values) => {
    expect(() => readDisposableTarget(values)).toThrow('Banco de teste recusado');
  });

  const identity = {
    database: name,
    username: name,
    session_username: name,
    rolsuper: false,
    rolcreatedb: false,
    rolcreaterole: false,
    comment: `blackstore-disposable:${runId}`,
  };
  const marker = { run_id: runId, database: name, owned: false, writable: false };
  const connection =
    (who: object, rows: object[] | Error): QueryRows =>
    async (sql) => {
      if (!sql.includes('lab_marker')) return [{ ...who }];
      if (rows instanceof Error) throw rows;
      return rows.map((row) => ({ ...row }));
    };
  const target = readDisposableTarget(env);

  it('aceita a conexão com identidade e marcador corretos', async () => {
    await expect(
      assertDisposableConnection(connection(identity, [marker]), target),
    ).resolves.toBeUndefined();
  });

  it.each<[string, object, object[] | Error]>([
    ['banco real diferente', { ...identity, database: 'blackstore' }, [marker]],
    ['usuário diferente', { ...identity, username: 'blackstore' }, [marker]],
    ['superusuário', { ...identity, rolsuper: true }, [marker]],
    ['sem comentário', { ...identity, comment: null }, [marker]],
    ['sem marcador', identity, new Error('relation does not exist')],
    ['marcador vazio', identity, []],
    ['marcador de outra execução', identity, [{ ...marker, run_id: 'ffff' }]],
    ['marcador criado pelo próprio teste', identity, [{ ...marker, owned: true }]],
    ['marcador alterável', identity, [{ ...marker, writable: true }]],
  ])('recusa %s', async (_, who, rows) => {
    await expect(assertDisposableConnection(connection(who, rows), target)).rejects.toThrow(
      'Banco de teste recusado',
    );
  });
});
