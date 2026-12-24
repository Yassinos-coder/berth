//! The read-only data viewer. Only the two questions below can be asked; there is no way to send SQL.

use serde_json::{json, Value};

use super::engine::{default_port, pg_user, redis_password};
use super::shell::{exec, tail, Docker};
use super::types::{Engine, Query};
use crate::docker::AgentResult;

const PAGE: u64 = 100;
const CELL: usize = 200;
/// A page must fit in one message to the panel.
const MAX_REPLY: usize = 200 * 1024;

pub fn run(
    docker: &Docker,
    container: &str,
    engine: Engine,
    port: u16,
    query: &Query,
) -> AgentResult<Value> {
    let viewer = Viewer {
        docker,
        container,
        port: if port == 0 {
            default_port(engine)
        } else {
            port
        },
    };
    let mut reply = match engine {
        Engine::Postgres => viewer.postgres(query),
        Engine::Mysql | Engine::Mariadb => viewer.mysql(engine, query),
        Engine::Mongo => viewer.mongo(query),
        Engine::Redis => viewer.redis(query),
        Engine::Volume | Engine::Panel => Err("there is nothing to browse here".into()),
    }?;
    trim(&mut reply);
    Ok(reply)
}

/// Drops rows from the end until the reply fits, and says where the next page starts.
fn trim(reply: &mut Value) {
    let offset = reply["offset"].as_u64().unwrap_or(0);
    let mut shortened = false;
    while reply.to_string().len() > MAX_REPLY {
        let Some(rows) = reply["rows"].as_array_mut() else {
            break;
        };
        if rows.len() <= 1 {
            break;
        }
        rows.truncate(rows.len() / 2);
        shortened = true;
    }
    if shortened {
        let shown = reply["rows"].as_array().map_or(0, Vec::len) as u64;
        reply["next"] = json!(offset + shown);
    }
}

fn pg_ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

fn literal(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn my_ident(name: &str) -> String {
    format!("`{}`", name.replace('`', "``"))
}

fn my_literal(value: &str) -> String {
    format!("'{}'", value.replace('\\', "\\\\").replace('\'', "''"))
}

fn page(columns: Vec<String>, rows: Vec<Value>, offset: u64) -> Value {
    let next = (rows.len() as u64 == PAGE).then_some(offset + PAGE);
    json!({ "columns": columns, "rows": rows, "offset": offset, "next": next })
}

struct Viewer<'a> {
    docker: &'a Docker,
    container: &'a str,
    port: u16,
}

impl Viewer<'_> {
    fn ask(&self, script: &str, env: &[(&str, &str)], input: &str) -> AgentResult<String> {
        let names: Vec<&str> = env.iter().map(|(name, _)| *name).collect();
        let args = exec(self.container, script, &names, true);
        let mut child = std::process::Command::new(&self.docker.bin)
            .args(&args)
            .envs(env.iter().copied())
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()?;
        if let Some(mut stdin) = child.stdin.take() {
            std::io::Write::write_all(&mut stdin, input.as_bytes())?;
        }
        let output = child.wait_with_output()?;
        if !output.status.success() {
            return Err(tail(&String::from_utf8_lossy(&output.stderr)).into());
        }
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    }

    /// One JSON value per line of output.
    fn lines(text: &str) -> Vec<Value> {
        text.lines()
            .filter_map(|line| serde_json::from_str(line).ok())
            .collect()
    }

    fn psql(&self, database: &str, sql: &str) -> AgentResult<Vec<Value>> {
        let script = format!(
            "PGPASSWORD=\"$POSTGRES_PASSWORD\" PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=15000' exec psql -q -X -At -v ON_ERROR_STOP=1 -U {} -p {} -d \"${{BERTH_DB:-${{POSTGRES_DB:-postgres}}}}\"",
            pg_user(),
            self.port
        );
        let env: &[(&str, &str)] = &[("BERTH_DB", database)];
        Ok(Self::lines(&self.ask(
            &script,
            if database.is_empty() { &[] } else { env },
            sql,
        )?))
    }

    fn postgres(&self, query: &Query) -> AgentResult<Value> {
        match query {
            Query::Tables { database } => {
                let databases = self.psql("", "select to_json(datname) from pg_database where datallowconn and not datistemplate order by datname;")?;
                let tables = self.psql(
                    database,
                    "select json_build_object('schema', n.nspname, 'name', c.relname, 'rows', case when c.reltuples < 0 then null else c.reltuples::bigint end) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind in ('r','p','v','m') and n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_toast%' order by 1::text limit 1000;",
                )?;
                let current = self.psql(database, "select to_json(current_database());")?;
                Ok(json!({ "databases": databases, "database": current.first(), "tables": tables }))
            }
            Query::Rows {
                database,
                schema,
                table,
                offset,
            } => {
                let columns: Vec<String> = self
                    .psql(
                        database,
                        &format!(
                            "select to_json(a.attname) from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = {} and c.relname = {} and a.attnum > 0 and not a.attisdropped order by a.attnum;",
                            literal(schema),
                            literal(table)
                        ),
                    )?
                    .iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect();
                if columns.is_empty() {
                    return Err("that table does not exist".into());
                }
                let cells: Vec<String> = columns
                    .iter()
                    .map(|c| format!("left({}::text, {CELL})", pg_ident(c)))
                    .collect();
                // `array[...]` rather than json_build_array, which stops at 100 arguments.
                let rows = self.psql(
                    database,
                    &format!(
                        "select to_json(array[{}]) from {}.{} limit {PAGE} offset {offset};",
                        cells.join(", "),
                        pg_ident(schema),
                        pg_ident(table)
                    ),
                )?;
                Ok(page(columns, rows, *offset))
            }
        }
    }

    fn mysql(&self, engine: Engine, query: &Query) -> AgentResult<Value> {
        let client = if engine == Engine::Mariadb {
            "MYSQL_PWD=\"${MARIADB_ROOT_PASSWORD:-$MYSQL_ROOT_PASSWORD}\" exec mariadb"
        } else {
            "MYSQL_PWD=\"$MYSQL_ROOT_PASSWORD\" exec mysql"
        };
        let script =
            format!("{client} -uroot -N -B --raw --binary-mode --default-character-set=utf8mb4");
        let ask = |sql: &str| -> AgentResult<Vec<Value>> {
            let input = format!("SET SESSION TRANSACTION READ ONLY;\n{sql}\n");
            Ok(Self::lines(&self.ask(&script, &[], &input)?))
        };
        match query {
            Query::Tables { .. } => {
                let tables = ask("SELECT JSON_OBJECT('schema', table_schema, 'name', table_name, 'rows', COALESCE(table_rows, 0)) FROM information_schema.tables WHERE table_schema NOT IN ('mysql','information_schema','performance_schema','sys') ORDER BY table_schema, table_name LIMIT 1000;")?;
                Ok(json!({ "databases": [], "tables": tables }))
            }
            Query::Rows {
                schema,
                table,
                offset,
                ..
            } => {
                let columns: Vec<String> = ask(&format!(
                    "SELECT JSON_QUOTE(column_name) FROM information_schema.columns WHERE table_schema = {} AND table_name = {} ORDER BY ordinal_position;",
                    my_literal(schema),
                    my_literal(table)
                ))?
                .iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect();
                if columns.is_empty() {
                    return Err("that table does not exist".into());
                }
                let cells: Vec<String> = columns
                    .iter()
                    .map(|c| format!("LEFT(CAST({} AS CHAR), {CELL})", my_ident(c)))
                    .collect();
                let rows = ask(&format!(
                    "SELECT JSON_ARRAY({}) FROM {}.{} LIMIT {PAGE} OFFSET {offset};",
                    cells.join(", "),
                    my_ident(schema),
                    my_ident(table)
                ))?;
                Ok(page(columns, rows, *offset))
            }
        }
    }

    /// Names travel in the environment, never inside the script.
    fn mongosh(&self, env: &[(&str, &str)], code: &str) -> AgentResult<Vec<Value>> {
        let script = format!(
            "exec mongosh --quiet --port {} ${{MONGO_INITDB_ROOT_USERNAME:+-u \"$MONGO_INITDB_ROOT_USERNAME\" -p \"$MONGO_INITDB_ROOT_PASSWORD\" --authenticationDatabase admin}} --eval \"$BERTH_JS\"",
            self.port
        );
        let mut env = env.to_vec();
        env.push(("BERTH_JS", code));
        Ok(Self::lines(&self.ask(&script, &env, "")?))
    }

    fn mongo(&self, query: &Query) -> AgentResult<Value> {
        match query {
            Query::Tables { database } => {
                let databases = self.mongosh(&[], "db.adminCommand({listDatabases:1}).databases.forEach(d => print(JSON.stringify(d.name)))")?;
                let current = if database.is_empty() {
                    databases
                        .iter()
                        .filter_map(Value::as_str)
                        .find(|name| !matches!(*name, "admin" | "config" | "local"))
                        .unwrap_or("admin")
                        .to_string()
                } else {
                    database.clone()
                };
                let tables = self.mongosh(
                    &[("BERTH_DB", &current)],
                    "const d = db.getSiblingDB(process.env.BERTH_DB); d.getCollectionNames().sort().slice(0, 1000).forEach(n => print(JSON.stringify({ schema: process.env.BERTH_DB, name: n, rows: d.getCollection(n).estimatedDocumentCount() })))",
                )?;
                Ok(json!({ "databases": databases, "database": current, "tables": tables }))
            }
            Query::Rows {
                schema,
                table,
                offset,
                ..
            } => {
                let skip = offset.to_string();
                let rows = self.mongosh(
                    &[("BERTH_DB", schema), ("BERTH_COLL", table), ("BERTH_SKIP", &skip)],
                    "db.getSiblingDB(process.env.BERTH_DB).getCollection(process.env.BERTH_COLL).find().skip(Number(process.env.BERTH_SKIP)).limit(100).maxTimeMS(15000).forEach(d => print(JSON.stringify([String(d._id), EJSON.stringify(d).slice(0, 1000)])))",
                )?;
                Ok(page(vec!["_id".into(), "document".into()], rows, *offset))
            }
        }
    }

    fn redis(&self, query: &Query) -> AgentResult<Value> {
        let Query::Rows { offset, .. } = query else {
            return Ok(
                json!({ "databases": [], "tables": [{ "schema": "", "name": "keys", "rows": null }] }),
            );
        };
        // EVAL_RO refuses any command that writes. The offset here is the scan cursor.
        const SCRIPT: &str = r#"local r = redis.call('SCAN', ARGV[1], 'COUNT', 100)
local out = {}
for i, key in ipairs(r[2]) do
  if i > 500 then break end
  local kind = redis.call('TYPE', key).ok
  local value = ''
  if kind == 'string' then value = redis.call('GETRANGE', key, 0, 199)
  elseif kind == 'list' then value = table.concat(redis.call('LRANGE', key, 0, 9), ', ')
  elseif kind == 'set' then value = table.concat(redis.call('SRANDMEMBER', key, 10), ', ')
  elseif kind == 'zset' then value = table.concat(redis.call('ZRANGE', key, 0, 9), ', ')
  elseif kind == 'hash' then local h = redis.call('HSCAN', key, 0, 'COUNT', 10) value = table.concat(h[2], ', ') end
  out[#out + 1] = { key, kind, tostring(redis.call('TTL', key)), string.sub(value, 1, 200) }
end
return cjson.encode({ r[1], out })"#;
        let password = redis_password(&self.docker.inspect(self.container)?);
        let script = format!(
            "cli=$(command -v redis-cli || command -v valkey-cli || command -v keydb-cli); export REDISCLI_AUTH=\"${{REDISCLI_AUTH:-$REDIS_PASSWORD}}\"; [ -n \"$REDISCLI_AUTH\" ] || unset REDISCLI_AUTH; exec \"$cli\" -p {} --raw EVAL_RO \"$BERTH_LUA\" 0 {offset}",
            self.port
        );
        let mut env = vec![("BERTH_LUA", SCRIPT)];
        if !password.is_empty() {
            env.push(("REDISCLI_AUTH", &password));
        }
        let text = self.ask(&script, &env, "")?;
        let parsed: Value = serde_json::from_str(text.trim()).map_err(|_| tail(&text))?;
        let cursor: u64 = parsed[0].as_str().and_then(|c| c.parse().ok()).unwrap_or(0);
        Ok(json!({
            "columns": ["key", "type", "ttl", "value"],
            // cjson writes an empty list as an object.
            "rows": parsed[1].as_array().cloned().unwrap_or_default(),
            "offset": offset,
            "next": (cursor != 0).then_some(cursor),
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifiers_and_literals_cannot_break_out() {
        assert_eq!(
            pg_ident("a\"; drop table x; --"),
            "\"a\"\"; drop table x; --\""
        );
        assert_eq!(literal("o'brien"), "'o''brien'");
        assert_eq!(my_literal("a\\' or 1=1"), "'a\\\\'' or 1=1'");
        assert_eq!(my_ident("a`b"), "`a``b`");
    }

    #[test]
    fn large_pages_are_shortened_with_a_cursor() {
        let rows: Vec<Value> = (0..100).map(|_| json!(["x".repeat(8000)])).collect();
        let mut reply = page(vec!["c".into()], rows, 200);
        trim(&mut reply);
        assert!(reply.to_string().len() <= MAX_REPLY);
        let shown = reply["rows"].as_array().unwrap().len() as u64;
        assert_eq!(reply["next"], json!(200 + shown));
    }
}
