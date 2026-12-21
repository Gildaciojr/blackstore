#!/usr/bin/env bash
# Cria um banco descartável exclusivo para os testes de integração.
# Uso: LAB_PG_PORT=<porta> LAB_PG_SUPERUSER=<usuário> test/support/provision-disposable-db.sh
# Exige um PostgreSQL de laboratório em 127.0.0.1. Nunca use um servidor com dados reais.
# Imprime as variáveis a exportar antes de rodar o jest.
set -euo pipefail

: "${LAB_PG_PORT:?informe a porta do PostgreSQL de laboratório}"
: "${LAB_PG_SUPERUSER:?informe o superusuário do laboratório}"
unset PGHOST PGHOSTADDR PGDATABASE PGUSER PGSERVICE DATABASE_URL

admin=(psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$LAB_PG_PORT" -U "$LAB_PG_SUPERUSER")

# Um servidor que hospeda o banco da loja não é laboratório.
found=$("${admin[@]}" -d postgres -Atc "SELECT count(*) FROM pg_database WHERE datname ILIKE 'blackstore%'")
if [ "$found" != "0" ]; then
  echo "Este servidor tem um banco da BLACKSTORE. Provisionamento recusado." >&2
  exit 1
fi

run_id=$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')
password=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
name="bs_test_${run_id}"
url="postgresql://${name}:${password}@127.0.0.1:${LAB_PG_PORT}/${name}"

"${admin[@]}" -d postgres <<SQL
CREATE ROLE ${name} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE ${name} OWNER ${name};
COMMENT ON DATABASE ${name} IS 'blackstore-disposable:${run_id}';
SQL

DATABASE_URL="$url" npx prisma migrate deploy >&2

"${admin[@]}" -d "$name" <<SQL
CREATE SCHEMA lab_marker;
CREATE TABLE lab_marker.disposable (run_id text PRIMARY KEY, database text NOT NULL);
INSERT INTO lab_marker.disposable VALUES ('${run_id}', '${name}');
GRANT USAGE ON SCHEMA lab_marker TO ${name};
GRANT SELECT ON lab_marker.disposable TO ${name};
SQL

printf 'export TEST_DATABASE_URL=%q\n' "$url"
printf 'export TEST_DATABASE_RUN_ID=%q\n' "$run_id"
printf 'export TEST_DATABASE_CONFIRM=%q\n' "APAGAR ${name}"
