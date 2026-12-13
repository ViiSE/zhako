use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, params};
use serde::Serialize;
use tauri::AppHandle;

use crate::{data_root, safe_name};

const DB_FILE: &str = "history.sqlite3";
const MAX_BODY_BYTES: usize = 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryUsage {
    pub db_bytes: u64,
    pub text_bytes: u64,
    pub message_count: i64,
    pub attachment_bytes: u64,
    pub attachment_count: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimResult {
    pub deleted: u64,
    pub text_bytes: u64,
    pub attachment_deleted: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrateResult {
    pub files: u64,
    pub imported: u64,
    pub skipped: u64,
}

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_root(app)?.join(DB_FILE))
}

fn open(app: &AppHandle) -> Result<Connection, String> {
    let path = db_path(app)?;
    let connection =
        Connection::open(&path).map_err(|error| format!("cannot open history db: {error}"))?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|error| format!("cannot configure history db: {error}"))?;
    let _ = connection.pragma_update(None, "journal_mode", "WAL");
    let _ = connection.pragma_update(None, "synchronous", "NORMAL");
    let _ = connection.pragma_update(None, "foreign_keys", "ON");
    init_schema(&connection)?;
    Ok(connection)
}

fn init_schema(connection: &Connection) -> Result<(), String> {
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                room_id TEXT NOT NULL,
                at INTEGER NOT NULL,
                body TEXT NOT NULL,
                attachment_path TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_messages_room_at
                ON messages(room_id, at);
            CREATE INDEX IF NOT EXISTS idx_messages_at
                ON messages(at);
            CREATE TABLE IF NOT EXISTS meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );",
        )
        .map_err(|error| format!("cannot create history schema: {error}"))?;
    let _ = connection.pragma_update(None, "user_version", 1_i64);
    Ok(())
}

fn validate_room(room: &str) -> Result<(), String> {
    safe_name(room)?;
    Ok(())
}

fn validate_body(body: &str) -> Result<(), String> {
    if body.is_empty() || body.len() > MAX_BODY_BYTES || body.contains(['\n', '\r']) {
        return Err("invalid history body".into());
    }
    Ok(())
}

fn text_bytes(connection: &Connection, room: Option<&str>) -> Result<u64, String> {
    let bytes: i64 = match room {
        Some(room) => connection
            .query_row(
                "SELECT COALESCE(SUM(length(CAST(body AS BLOB))), 0) FROM messages WHERE room_id = ?1",
                params![room],
                |row| row.get(0),
            )
            .map_err(|error| format!("cannot measure history: {error}"))?,
        None => connection
            .query_row(
                "SELECT COALESCE(SUM(length(CAST(body AS BLOB))), 0) FROM messages",
                [],
                |row| row.get(0),
            )
            .map_err(|error| format!("cannot measure history: {error}"))?,
    };
    Ok(bytes.max(0) as u64)
}

fn directory_size(path: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    entries
        .filter_map(Result::ok)
        .map(|entry| {
            let path = entry.path();
            match fs::metadata(&path) {
                Ok(meta) if meta.is_dir() => directory_size(&path),
                Ok(meta) => meta.len(),
                Err(_) => 0,
            }
        })
        .sum()
}

fn db_size(path: &Path) -> u64 {
    let mut total = fs::metadata(path).map(|meta| meta.len()).unwrap_or(0);
    for suffix in ["-wal", "-shm"] {
        let side = PathBuf::from(format!("{}{suffix}", path.display()));
        total += fs::metadata(side).map(|meta| meta.len()).unwrap_or(0);
    }
    total
}

fn attachment_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = data_root(app)?.join("attachments");
    fs::create_dir_all(&dir).map_err(|error| format!("cannot create attachment dir: {error}"))?;
    Ok(dir)
}

/// Removes files in `attachments/` that are no longer referenced by any
/// message. Safe to call after trim/clear; unreferenced files are garbage.
fn cleanup_attachments(app: &AppHandle, connection: &Connection) -> Result<u64, String> {
    let dir = attachment_dir(app)?;
    let mut referenced = HashSet::new();
    let mut statement = connection
        .prepare("SELECT DISTINCT attachment_path FROM messages WHERE attachment_path IS NOT NULL")
        .map_err(|error| format!("cannot read attachment refs: {error}"))?;
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| format!("cannot read attachment refs: {error}"))?;
    for row in rows {
        if let Ok(name) = row {
            referenced.insert(name);
        }
    }

    let mut removed = 0_u64;
    let entries =
        fs::read_dir(&dir).map_err(|error| format!("cannot list attachments: {error}"))?;
    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        if !referenced.contains(name) && fs::remove_file(&path).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

fn trim_messages(connection: &Connection, max_bytes: u64) -> Result<u64, String> {
    let mut deleted = 0_u64;
    loop {
        if text_bytes(connection, None)? <= max_bytes {
            break;
        }
        let total: i64 = connection
            .query_row("SELECT COUNT(*) FROM messages", [], |row| row.get(0))
            .map_err(|error| format!("cannot count history: {error}"))?;
        if total <= 0 {
            break;
        }
        // Drop the oldest tenth at a time. Never delete the whole table in one
        // pass when only a little space is needed.
        let batch = (total / 10).max(1);
        let count = connection
            .execute(
                "DELETE FROM messages WHERE id IN (
                    SELECT id FROM messages ORDER BY at ASC LIMIT ?1
                )",
                params![batch],
            )
            .map_err(|error| format!("cannot trim history: {error}"))?;
        deleted += count as u64;
        if count == 0 {
            break;
        }
    }
    Ok(deleted)
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis() as i64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn history_db_append(
    app: AppHandle,
    room: String,
    id: String,
    at: i64,
    body: String,
    attachment_path: Option<String>,
) -> Result<(), String> {
    validate_room(&room)?;
    if id.is_empty() || id.len() > 128 || at <= 0 {
        return Err("invalid history message".into());
    }
    validate_body(&body)?;
    let attachment = match attachment_path {
        Some(value) => Some(safe_name(&value)?.to_string()),
        None => None,
    };

    let connection = open(&app)?;
    connection
        .execute(
            "INSERT OR IGNORE INTO messages (id, room_id, at, body, attachment_path)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, room, at, body, attachment],
        )
        .map_err(|error| format!("cannot append history: {error}"))?;
    Ok(())
}

#[tauri::command]
pub fn history_db_page(
    app: AppHandle,
    room: String,
    before_at: Option<i64>,
    limit: u32,
) -> Result<Vec<String>, String> {
    validate_room(&room)?;
    let limit = limit.clamp(1, 500) as i64;
    let connection = open(&app)?;
    let mut bodies = Vec::new();
    if let Some(before) = before_at {
        let mut statement = connection
            .prepare(
                "SELECT body FROM messages
                 WHERE room_id = ?1 AND at < ?2
                 ORDER BY at DESC LIMIT ?3",
            )
            .map_err(|error| format!("cannot prepare history page: {error}"))?;
        let rows = statement
            .query_map(params![room, before, limit], |row| row.get::<_, String>(0))
            .map_err(|error| format!("cannot read history page: {error}"))?;
        for row in rows {
            if let Ok(body) = row {
                bodies.push(body);
            }
        }
    } else {
        let mut statement = connection
            .prepare(
                "SELECT body FROM messages
                 WHERE room_id = ?1
                 ORDER BY at DESC LIMIT ?2",
            )
            .map_err(|error| format!("cannot prepare history page: {error}"))?;
        let rows = statement
            .query_map(params![room, limit], |row| row.get::<_, String>(0))
            .map_err(|error| format!("cannot read history page: {error}"))?;
        for row in rows {
            if let Ok(body) = row {
                bodies.push(body);
            }
        }
    }
    bodies.reverse();
    Ok(bodies)
}

#[tauri::command]
pub fn history_db_count(app: AppHandle, room: String) -> Result<i64, String> {
    validate_room(&room)?;
    let connection = open(&app)?;
    connection
        .query_row(
            "SELECT COUNT(*) FROM messages WHERE room_id = ?1",
            params![room],
            |row| row.get(0),
        )
        .map_err(|error| format!("cannot count history: {error}"))
}

#[tauri::command]
pub fn history_db_usage(app: AppHandle, room: Option<String>) -> Result<HistoryUsage, String> {
    if let Some(value) = room.as_deref() {
        validate_room(value)?;
    }
    let connection = open(&app)?;
    let message_count: i64 = match room.as_deref() {
        Some(room) => connection
            .query_row(
                "SELECT COUNT(*) FROM messages WHERE room_id = ?1",
                params![room],
                |row| row.get(0),
            )
            .map_err(|error| format!("cannot count history: {error}"))?,
        None => connection
            .query_row("SELECT COUNT(*) FROM messages", [], |row| row.get(0))
            .map_err(|error| format!("cannot count history: {error}"))?,
    };
    let dir = attachment_dir(&app)?;
    let attachment_count = fs::read_dir(&dir)
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .filter(|entry| entry.path().is_file())
                .count()
        })
        .unwrap_or(0) as u64;
    Ok(HistoryUsage {
        db_bytes: db_size(&db_path(&app)?),
        text_bytes: text_bytes(&connection, room.as_deref())?,
        message_count,
        attachment_bytes: directory_size(&dir),
        attachment_count,
    })
}

#[tauri::command]
pub fn history_db_trim(
    app: AppHandle,
    max_bytes: u64,
    retention_days: u32,
) -> Result<TrimResult, String> {
    let connection = open(&app)?;
    let mut deleted = 0_u64;
    if retention_days > 0 {
        let cutoff = now_millis() - i64::from(retention_days) * 24 * 60 * 60 * 1000;
        let expired = connection
            .execute("DELETE FROM messages WHERE at < ?1", params![cutoff])
            .map_err(|error| format!("cannot apply history retention: {error}"))?;
        deleted += expired as u64;
    }

    if max_bytes > 0 {
        deleted += trim_messages(&connection, max_bytes)?;
    }

    let removed = cleanup_attachments(&app, &connection)?;
    let _ = connection.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    Ok(TrimResult {
        deleted,
        text_bytes: text_bytes(&connection, None)?,
        attachment_deleted: removed,
    })
}

#[tauri::command]
pub fn history_db_clear(app: AppHandle, room: Option<String>) -> Result<u64, String> {
    if let Some(value) = room.as_deref() {
        validate_room(value)?;
    }
    let connection = open(&app)?;
    let deleted = match room.as_deref() {
        Some(room) => connection
            .execute("DELETE FROM messages WHERE room_id = ?1", params![room])
            .map_err(|error| format!("cannot clear history: {error}"))?,
        None => connection
            .execute("DELETE FROM messages", [])
            .map_err(|error| format!("cannot clear history: {error}"))?,
    };
    cleanup_attachments(&app, &connection)?;
    let _ = connection.execute_batch("VACUUM;");
    Ok(deleted as u64)
}

#[tauri::command]
pub fn history_db_migrate(app: AppHandle) -> Result<MigrateResult, String> {
    let dir = data_root(&app)?.join("history");
    fs::create_dir_all(&dir).map_err(|error| format!("cannot create history dir: {error}"))?;
    let connection = open(&app)?;
    let mut files = 0_u64;
    let mut imported = 0_u64;
    let mut skipped = 0_u64;

    let entries = fs::read_dir(&dir).map_err(|error| format!("cannot list history: {error}"))?;
    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("jsonl") {
            continue;
        }
        let Some(room) = path.file_stem().and_then(|value| value.to_str()) else {
            continue;
        };
        if validate_room(room).is_err() {
            continue;
        }
        files += 1;
        let raw =
            fs::read_to_string(&path).map_err(|error| format!("cannot read history: {error}"))?;
        for line in raw.lines() {
            let line = line.trim_end_matches('\r');
            if line.trim().is_empty() || line.len() > MAX_BODY_BYTES {
                skipped += 1;
                continue;
            }
            let Ok(value) = serde_json::from_str::<serde_json::Value>(line) else {
                skipped += 1;
                continue;
            };
            let Some(id) = value.get("id").and_then(|item| item.as_str()) else {
                skipped += 1;
                continue;
            };
            let Some(at) = value.get("at").and_then(|item| item.as_i64()) else {
                skipped += 1;
                continue;
            };
            let attachment = value
                .get("attachment")
                .and_then(|item| item.get("path"))
                .and_then(|item| item.as_str())
                .and_then(|item| safe_name(item).ok())
                .map(str::to_string);
            match connection.execute(
                "INSERT OR IGNORE INTO messages (id, room_id, at, body, attachment_path)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, room, at, line, attachment],
            ) {
                Ok(0) => skipped += 1,
                Ok(_) => imported += 1,
                Err(_) => skipped += 1,
            }
        }
        let backup = path.with_extension("migrated");
        let backup = if backup.exists() {
            path.with_extension(format!("migrated-{}", now_millis()))
        } else {
            backup
        };
        let _ = fs::rename(&path, backup);
    }

    Ok(MigrateResult {
        files,
        imported,
        skipped,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory() -> Connection {
        let connection = Connection::open_in_memory().expect("open memory db");
        init_schema(&connection).expect("schema");
        connection
    }

    fn insert(connection: &Connection, id: &str, at: i64, body_size: usize) {
        let body = "x".repeat(body_size);
        connection
            .execute(
                "INSERT INTO messages (id, room_id, at, body) VALUES (?1, 'room', ?2, ?3)",
                params![id, at, body],
            )
            .expect("insert");
    }

    #[test]
    fn page_returns_newest_in_chronological_order() {
        let connection = memory();
        insert(&connection, "a", 1, 10);
        insert(&connection, "b", 2, 10);
        insert(&connection, "c", 3, 10);
        let mut statement = connection
            .prepare("SELECT id FROM messages WHERE room_id = 'room' ORDER BY at DESC LIMIT 2")
            .unwrap();
        let ids: Vec<String> = statement
            .query_map([], |row| row.get(0))
            .unwrap()
            .filter_map(Result::ok)
            .collect();
        assert_eq!(ids, vec!["c", "b"]);
    }

    #[test]
    fn trims_oldest_rows_to_byte_budget() {
        let connection = memory();
        insert(&connection, "a", 1, 100);
        insert(&connection, "b", 2, 100);
        insert(&connection, "c", 3, 100);
        let before = text_bytes(&connection, None).unwrap();
        assert_eq!(before, 300);
        let deleted = trim_messages(&connection, 150).unwrap();
        assert_eq!(deleted, 2);
        assert_eq!(text_bytes(&connection, None).unwrap(), 100);
        let remaining: String = connection
            .query_row("SELECT id FROM messages", [], |row| row.get(0))
            .unwrap();
        assert_eq!(remaining, "c");
    }

    #[test]
    fn body_validation_rejects_newlines() {
        assert!(validate_body("ok").is_ok());
        assert!(validate_body("bad\nline").is_err());
    }
}
