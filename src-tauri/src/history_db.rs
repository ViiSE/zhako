use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::AppHandle;
use unicode_normalization::UnicodeNormalization;

use crate::{data_root, safe_name};

const DB_FILE: &str = "history.sqlite3";
const MAX_BODY_BYTES: usize = 1024 * 1024;
const SCHEMA_VERSION: i64 = 2;
const MAX_PIN_ID_BYTES: usize = 128;
const MAX_PIN_TEXT_CHARS: usize = 1000;
const MAX_PIN_AUTHOR_CHARS: usize = 64;
const MAX_PIN_ATTACHMENT_CHARS: usize = 255;
const MAX_PIN_MIME_CHARS: usize = 100;
const MAX_PINS_PER_ROOM: i64 = 100;
const SEARCH_MIN_CHARS: usize = 2;
const SEARCH_MAX_CHARS: usize = 200;
const SEARCH_MAX_LIMIT: i64 = 100;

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

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryContext {
    pub records: Vec<String>,
    pub has_older: bool,
    pub has_newer: bool,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistorySearch {
    pub records: Vec<String>,
    pub has_more: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PinnedMessage {
    pub message_id: String,
    pub at: i64,
    pub pinned_at: i64,
    pub user_id: String,
    pub author_name: String,
    pub text: String,
    pub attachment_name: Option<String>,
    pub attachment_mime: Option<String>,
}

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_root(app)?.join(DB_FILE))
}

fn open(app: &AppHandle) -> Result<Connection, String> {
    let path = db_path(app)?;
    let mut connection =
        Connection::open(&path).map_err(|error| format!("cannot open history db: {error}"))?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|error| format!("cannot configure history db: {error}"))?;
    let _ = connection.pragma_update(None, "journal_mode", "WAL");
    let _ = connection.pragma_update(None, "synchronous", "NORMAL");
    let _ = connection.pragma_update(None, "foreign_keys", "ON");
    migrate(&mut connection)?;
    Ok(connection)
}

fn schema_version(connection: &Connection) -> Result<i64, String> {
    connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|error| format!("cannot read history db version: {error}"))
}

fn has_column(connection: &Connection, table: &str, column: &str) -> Result<bool, String> {
    let mut statement = connection
        .prepare(&format!("PRAGMA table_info({table})"))
        .map_err(|error| format!("cannot inspect history schema: {error}"))?;
    let rows = statement
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|error| format!("cannot inspect history schema: {error}"))?;
    for row in rows {
        let name = row.map_err(|error| format!("cannot inspect history schema: {error}"))?;
        if name == column {
            return Ok(true);
        }
    }
    Ok(false)
}

fn normalize_search_text(value: &str) -> String {
    value.nfc().collect::<String>().to_lowercase()
}

fn build_search_text(text: &str, name: &str, attachment_name: &str) -> String {
    normalize_search_text(&format!("{text}\n{name}\n{attachment_name}"))
}

fn search_text_from_body(body: &str) -> String {
    let Ok(value) = serde_json::from_str::<Value>(body) else {
        return String::new();
    };
    let text = value.get("text").and_then(Value::as_str).unwrap_or("");
    let name = value.get("name").and_then(Value::as_str).unwrap_or("");
    let attachment = value
        .get("attachment")
        .and_then(|item| item.get("name"))
        .and_then(Value::as_str)
        .unwrap_or("");
    build_search_text(text, name, attachment)
}

fn backfill_search_text(connection: &Connection) -> Result<(), String> {
    let rows: Vec<(String, String)> = {
        let mut statement = connection
            .prepare("SELECT id, body FROM messages")
            .map_err(|error| format!("cannot read history for backfill: {error}"))?;
        let mapped = statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|error| format!("cannot read history for backfill: {error}"))?;
        let mut rows = Vec::new();
        for row in mapped {
            rows.push(row.map_err(|error| format!("cannot read history for backfill: {error}"))?);
        }
        rows
    };
    for (id, body) in rows {
        let search_text = search_text_from_body(&body);
        connection
            .execute(
                "UPDATE messages SET search_text = ?1 WHERE id = ?2",
                params![search_text, id],
            )
            .map_err(|error| format!("cannot backfill history search: {error}"))?;
    }
    Ok(())
}

fn apply_schema_v2(connection: &Connection) -> Result<(), String> {
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                room_id TEXT NOT NULL,
                at INTEGER NOT NULL,
                body TEXT NOT NULL,
                attachment_path TEXT,
                search_text TEXT NOT NULL DEFAULT ''
            );
            CREATE INDEX IF NOT EXISTS idx_messages_room_at
                ON messages(room_id, at);
            CREATE INDEX IF NOT EXISTS idx_messages_at
                ON messages(at);
            CREATE TABLE IF NOT EXISTS meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS pins (
                room_id TEXT NOT NULL,
                message_id TEXT NOT NULL,
                pinned_at INTEGER NOT NULL,
                at INTEGER NOT NULL,
                user_id TEXT NOT NULL,
                author_name TEXT NOT NULL,
                text TEXT NOT NULL,
                attachment_name TEXT,
                attachment_mime TEXT,
                PRIMARY KEY (room_id, message_id)
            );
            CREATE INDEX IF NOT EXISTS pins_room_pinned_at
                ON pins(room_id, pinned_at DESC);",
        )
        .map_err(|error| format!("cannot create history schema: {error}"))?;
    if !has_column(connection, "messages", "search_text")? {
        connection
            .execute_batch("ALTER TABLE messages ADD COLUMN search_text TEXT NOT NULL DEFAULT '';")
            .map_err(|error| format!("cannot add history search column: {error}"))?;
    }
    backfill_search_text(connection)
}

fn migrate(connection: &mut Connection) -> Result<(), String> {
    let version = schema_version(connection)?;
    if version > SCHEMA_VERSION {
        return Err(format!(
            "history db version {version} is newer than supported {SCHEMA_VERSION}"
        ));
    }
    if version == SCHEMA_VERSION {
        return Ok(());
    }

    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("cannot start history migration: {error}"))?;
    let current = schema_version(&transaction)?;
    if current > SCHEMA_VERSION {
        return Err(format!(
            "history db version {current} is newer than supported {SCHEMA_VERSION}"
        ));
    }
    if current < SCHEMA_VERSION {
        apply_schema_v2(&transaction)?;
        transaction
            .pragma_update(None, "user_version", SCHEMA_VERSION)
            .map_err(|error| format!("cannot update history db version: {error}"))?;
    }
    transaction
        .commit()
        .map_err(|error| format!("cannot commit history migration: {error}"))
}

fn validate_room(room: &str) -> Result<(), String> {
    safe_name(room)?;
    Ok(())
}

fn normalize_search_query(query: &str) -> Result<String, String> {
    let trimmed = query.trim();
    let chars = trimmed.chars().count();
    if !(SEARCH_MIN_CHARS..=SEARCH_MAX_CHARS).contains(&chars)
        || trimmed.chars().any(char::is_control)
    {
        return Err("invalid search query".into());
    }
    Ok(normalize_search_text(trimmed))
}

fn validate_body(body: &str) -> Result<(), String> {
    if body.is_empty() || body.len() > MAX_BODY_BYTES || body.contains(['\n', '\r']) {
        return Err("invalid history body".into());
    }
    Ok(())
}

fn validate_pin_message_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > MAX_PIN_ID_BYTES
        || id
            .chars()
            .any(|value| value.is_control() || value.is_whitespace())
    {
        return Err("invalid pin message id".into());
    }
    Ok(())
}

fn validate_pin_snapshot(pin: &PinnedMessage) -> Result<(), String> {
    validate_pin_message_id(&pin.message_id)?;
    if pin.at <= 0 || pin.pinned_at <= 0 {
        return Err("invalid pin timestamp".into());
    }
    if pin.user_id.is_empty()
        || pin.user_id.len() > MAX_PIN_ID_BYTES
        || pin.user_id.chars().any(char::is_control)
    {
        return Err("invalid pin user id".into());
    }
    let author = pin.author_name.trim();
    if author.is_empty()
        || author.chars().count() > MAX_PIN_AUTHOR_CHARS
        || author.chars().any(char::is_control)
    {
        return Err("invalid pin author name".into());
    }
    if pin.text.chars().count() > MAX_PIN_TEXT_CHARS
        || pin.text.len() > MAX_BODY_BYTES
        || pin.text.contains('\0')
    {
        return Err("invalid pin text".into());
    }
    if let Some(name) = pin.attachment_name.as_deref() {
        let name = name.trim();
        if name.is_empty()
            || name.chars().count() > MAX_PIN_ATTACHMENT_CHARS
            || name.chars().any(char::is_control)
        {
            return Err("invalid pin attachment name".into());
        }
    }
    if let Some(mime) = pin.attachment_mime.as_deref() {
        if mime.is_empty()
            || mime.chars().count() > MAX_PIN_MIME_CHARS
            || mime.chars().any(char::is_control)
        {
            return Err("invalid pin attachment mime".into());
        }
    }
    if pin.text.trim().is_empty() && pin.attachment_name.is_none() {
        return Err("pin snapshot is empty".into());
    }
    Ok(())
}

fn pin_count(connection: &Connection, room: &str) -> Result<i64, String> {
    connection
        .query_row(
            "SELECT COUNT(*) FROM pins WHERE room_id = ?1",
            params![room],
            |row| row.get(0),
        )
        .map_err(|error| format!("cannot count pins: {error}"))
}

fn ensure_pin_limit(connection: &Connection, room: &str) -> Result<(), String> {
    validate_room(room)?;
    if pin_count(connection, room)? >= MAX_PINS_PER_ROOM {
        return Err(format!("pin limit reached (max {MAX_PINS_PER_ROOM})"));
    }
    Ok(())
}

fn pin_message(connection: &mut Connection, room: &str, pin: &PinnedMessage) -> Result<(), String> {
    validate_room(room)?;
    validate_pin_snapshot(pin)?;
    let tx = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("cannot start pin transaction: {error}"))?;
    let exists: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM pins WHERE room_id = ?1 AND message_id = ?2)",
            params![room, pin.message_id.as_str()],
            |row| row.get(0),
        )
        .map_err(|error| format!("cannot check pin: {error}"))?;
    if !exists {
        ensure_pin_limit(&tx, room)?;
        tx.execute(
            "INSERT INTO pins (
                room_id, message_id, pinned_at, at, user_id, author_name, text,
                attachment_name, attachment_mime
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                room,
                pin.message_id.as_str(),
                pin.pinned_at,
                pin.at,
                pin.user_id.as_str(),
                pin.author_name.trim(),
                pin.text.as_str(),
                pin.attachment_name.as_deref().map(str::trim),
                pin.attachment_mime.as_deref().map(str::trim),
            ],
        )
        .map_err(|error| format!("cannot pin message: {error}"))?;
    }
    tx.commit()
        .map_err(|error| format!("cannot commit pin: {error}"))
}

fn unpin_message(connection: &Connection, room: &str, message_id: &str) -> Result<u64, String> {
    validate_room(room)?;
    validate_pin_message_id(message_id)?;
    connection
        .execute(
            "DELETE FROM pins WHERE room_id = ?1 AND message_id = ?2",
            params![room, message_id],
        )
        .map(|count| count as u64)
        .map_err(|error| format!("cannot unpin message: {error}"))
}

fn list_pins(connection: &Connection, room: &str) -> Result<Vec<PinnedMessage>, String> {
    validate_room(room)?;
    let mut statement = connection
        .prepare(
            "SELECT message_id, at, pinned_at, user_id, author_name, text,
                    attachment_name, attachment_mime
             FROM pins
             WHERE room_id = ?1
             ORDER BY pinned_at DESC, message_id ASC",
        )
        .map_err(|error| format!("cannot prepare pins: {error}"))?;
    let rows = statement
        .query_map(params![room], |row| {
            Ok(PinnedMessage {
                message_id: row.get(0)?,
                at: row.get(1)?,
                pinned_at: row.get(2)?,
                user_id: row.get(3)?,
                author_name: row.get(4)?,
                text: row.get(5)?,
                attachment_name: row.get(6)?,
                attachment_mime: row.get(7)?,
            })
        })
        .map_err(|error| format!("cannot read pins: {error}"))?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|error| format!("cannot read pins: {error}"))
}

fn context_around(
    connection: &Connection,
    room: &str,
    message_id: &str,
    before: i64,
    after: i64,
) -> Result<Option<HistoryContext>, String> {
    validate_room(room)?;
    validate_pin_message_id(message_id)?;
    let anchor: Option<(i64, String)> = connection
        .query_row(
            "SELECT at, body FROM messages WHERE room_id = ?1 AND id = ?2",
            params![room, message_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|error| format!("cannot locate history message: {error}"))?;
    let Some((anchor_at, anchor_body)) = anchor else {
        return Ok(None);
    };

    let before = before.clamp(0, 500);
    let after = after.clamp(0, 500);

    let mut older: Vec<String> = {
        let mut statement = connection
            .prepare(
                "SELECT body FROM messages
                 WHERE room_id = ?1 AND (at < ?2 OR (at = ?2 AND id < ?3))
                 ORDER BY at DESC, id DESC LIMIT ?4",
            )
            .map_err(|error| format!("cannot prepare history context: {error}"))?;
        let rows = statement
            .query_map(params![room, anchor_at, message_id, before + 1], |row| {
                row.get::<_, String>(0)
            })
            .map_err(|error| format!("cannot read history context: {error}"))?;
        let mut values = Vec::new();
        for row in rows {
            values.push(row.map_err(|error| format!("cannot read history context: {error}"))?);
        }
        values
    };
    let has_older = older.len() as i64 > before;
    older.truncate(before as usize);
    older.reverse();

    let mut newer: Vec<String> = {
        let mut statement = connection
            .prepare(
                "SELECT body FROM messages
                 WHERE room_id = ?1 AND (at > ?2 OR (at = ?2 AND id > ?3))
                 ORDER BY at ASC, id ASC LIMIT ?4",
            )
            .map_err(|error| format!("cannot prepare history context: {error}"))?;
        let rows = statement
            .query_map(params![room, anchor_at, message_id, after + 1], |row| {
                row.get::<_, String>(0)
            })
            .map_err(|error| format!("cannot read history context: {error}"))?;
        let mut values = Vec::new();
        for row in rows {
            values.push(row.map_err(|error| format!("cannot read history context: {error}"))?);
        }
        values
    };
    let has_newer = newer.len() as i64 > after;
    newer.truncate(after as usize);

    let mut records = older;
    records.push(anchor_body);
    records.extend(newer);
    Ok(Some(HistoryContext {
        records,
        has_older,
        has_newer,
    }))
}

fn search_messages(
    connection: &Connection,
    room: &str,
    query: &str,
    limit: i64,
    offset: i64,
) -> Result<HistorySearch, String> {
    validate_room(room)?;
    let normalized = normalize_search_query(query)?;
    let limit = limit.clamp(1, SEARCH_MAX_LIMIT);
    let offset = offset.max(0);
    let mut statement = connection
        .prepare(
            "SELECT body FROM messages
             WHERE room_id = ?1 AND instr(search_text, ?2) > 0
             ORDER BY at DESC, id DESC
             LIMIT ?3 OFFSET ?4",
        )
        .map_err(|error| format!("cannot prepare history search: {error}"))?;
    let rows = statement
        .query_map(params![room, normalized, limit + 1, offset], |row| {
            row.get::<_, String>(0)
        })
        .map_err(|error| format!("cannot run history search: {error}"))?;
    let mut records = Vec::new();
    for row in rows {
        records.push(row.map_err(|error| format!("cannot read history search: {error}"))?);
    }
    let has_more = records.len() as i64 > limit;
    records.truncate(limit as usize);
    Ok(HistorySearch { records, has_more })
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

    let search_text = search_text_from_body(&body);
    let connection = open(&app)?;
    connection
        .execute(
            "INSERT OR IGNORE INTO messages
                 (id, room_id, at, body, attachment_path, search_text)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, room, at, body, attachment, search_text],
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
pub fn history_db_context(
    app: AppHandle,
    room: String,
    message_id: String,
    before: u32,
    after: u32,
) -> Result<Option<HistoryContext>, String> {
    validate_room(&room)?;
    let connection = open(&app)?;
    context_around(
        &connection,
        &room,
        &message_id,
        i64::from(before.min(500)),
        i64::from(after.min(500)),
    )
}

#[tauri::command]
pub fn history_db_search(
    app: AppHandle,
    room: String,
    query: String,
    limit: u32,
    offset: u32,
) -> Result<HistorySearch, String> {
    validate_room(&room)?;
    let connection = open(&app)?;
    search_messages(
        &connection,
        &room,
        &query,
        i64::from(limit),
        i64::from(offset),
    )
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
pub fn history_db_pin(app: AppHandle, room: String, pin: PinnedMessage) -> Result<(), String> {
    let mut connection = open(&app)?;
    pin_message(&mut connection, &room, &pin)
}

#[tauri::command]
pub fn history_db_unpin(app: AppHandle, room: String, message_id: String) -> Result<u64, String> {
    let connection = open(&app)?;
    unpin_message(&connection, &room, &message_id)
}

#[tauri::command]
pub fn history_db_pins(app: AppHandle, room: String) -> Result<Vec<PinnedMessage>, String> {
    let connection = open(&app)?;
    list_pins(&connection, &room)
}

#[tauri::command]
pub fn history_db_pin_count(app: AppHandle, room: String) -> Result<i64, String> {
    validate_room(&room)?;
    let connection = open(&app)?;
    pin_count(&connection, &room)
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
            let search_text = search_text_from_body(line);
            match connection.execute(
                "INSERT OR IGNORE INTO messages
                     (id, room_id, at, body, attachment_path, search_text)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![id, room, at, line, attachment, search_text],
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
        let mut connection = Connection::open_in_memory().expect("open memory db");
        migrate(&mut connection).expect("schema");
        connection
    }

    fn v1_memory() -> Connection {
        let connection = Connection::open_in_memory().expect("open memory db");
        connection
            .execute_batch(
                "CREATE TABLE messages (
                    id TEXT PRIMARY KEY,
                    room_id TEXT NOT NULL,
                    at INTEGER NOT NULL,
                    body TEXT NOT NULL,
                    attachment_path TEXT
                );
                CREATE INDEX idx_messages_room_at ON messages(room_id, at);
                CREATE INDEX idx_messages_at ON messages(at);
                CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                PRAGMA user_version = 1;",
            )
            .expect("v1 schema");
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

    fn valid_pin() -> PinnedMessage {
        PinnedMessage {
            message_id: "message-1".into(),
            at: 100,
            pinned_at: 200,
            user_id: "user-1".into(),
            author_name: "Аня".into(),
            text: "Привет".into(),
            attachment_name: None,
            attachment_mime: None,
        }
    }

    fn search_text(connection: &Connection, id: &str) -> String {
        connection
            .query_row(
                "SELECT search_text FROM messages WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .expect("search_text")
    }

    #[test]
    fn fresh_db_creates_v2_schema() {
        let connection = memory();
        assert_eq!(schema_version(&connection).unwrap(), 2);
        assert!(has_column(&connection, "messages", "search_text").unwrap());
        let pins: i64 = connection
            .query_row("SELECT COUNT(*) FROM pins", [], |row| row.get(0))
            .unwrap();
        assert_eq!(pins, 0);
    }

    #[test]
    fn migrates_v1_and_backfills_search_text() {
        let mut connection = v1_memory();
        let body = r#"{"id":"m1","at":10,"text":"Привет Мир","userId":"u1","name":"Аня","attachment":{"name":"Фото.PNG","mime":"image/png"}}"#;
        connection
            .execute(
                "INSERT INTO messages (id, room_id, at, body) VALUES ('m1', 'room', 10, ?1)",
                params![body],
            )
            .unwrap();
        migrate(&mut connection).unwrap();

        assert_eq!(schema_version(&connection).unwrap(), 2);
        assert!(has_column(&connection, "messages", "search_text").unwrap());
        let stored = search_text(&connection, "m1");
        assert!(stored.contains("привет мир"));
        assert!(stored.contains("аня"));
        assert!(stored.contains("фото.png"));
        assert!(stored.contains('\n'));
        connection
            .execute(
                "INSERT INTO pins (room_id, message_id, pinned_at, at, user_id, author_name, text)
                 VALUES ('room', 'm1', 200, 10, 'u1', 'Аня', 'Привет Мир')",
                [],
            )
            .unwrap();
    }

    #[test]
    fn migration_is_idempotent() {
        let mut connection = v1_memory();
        connection
            .execute(
                "INSERT INTO messages (id, room_id, at, body) VALUES
                    ('good', 'room', 10, '{\"text\":\"Hello\",\"name\":\"Bob\"}'),
                    ('bad', 'room', 11, 'not-json')",
                [],
            )
            .unwrap();
        migrate(&mut connection).unwrap();
        let first = search_text(&connection, "good");
        migrate(&mut connection).unwrap();

        assert_eq!(schema_version(&connection).unwrap(), 2);
        assert_eq!(search_text(&connection, "good"), first);
        assert_eq!(first, "hello\nbob\n");
        assert_eq!(search_text(&connection, "bad"), "");
        let count: i64 = connection
            .query_row("SELECT COUNT(*) FROM messages", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 2);
    }

    #[test]
    fn newer_db_version_is_rejected_without_changes() {
        let mut connection = v1_memory();
        connection
            .pragma_update(None, "user_version", 3_i64)
            .unwrap();
        let error = migrate(&mut connection).unwrap_err();
        assert!(error.contains("newer"));
        assert_eq!(schema_version(&connection).unwrap(), 3);
        assert!(!has_column(&connection, "messages", "search_text").unwrap());
    }

    #[test]
    fn pin_snapshot_validation_covers_limits() {
        let valid = valid_pin();
        assert!(validate_pin_snapshot(&valid).is_ok());

        let mut empty = valid.clone();
        empty.text = "  ".into();
        assert!(validate_pin_snapshot(&empty).is_err());
        let mut attachment_only = empty;
        attachment_only.attachment_name = Some("image.png".into());
        attachment_only.attachment_mime = Some("image/png".into());
        assert!(validate_pin_snapshot(&attachment_only).is_ok());

        let mut long_text = valid.clone();
        long_text.text = "я".repeat(MAX_PIN_TEXT_CHARS + 1);
        assert!(validate_pin_snapshot(&long_text).is_err());

        let mut long_author = valid.clone();
        long_author.author_name = "a".repeat(MAX_PIN_AUTHOR_CHARS + 1);
        assert!(validate_pin_snapshot(&long_author).is_err());

        let mut bad_id = valid.clone();
        bad_id.message_id = "bad id".into();
        assert!(validate_pin_snapshot(&bad_id).is_err());

        let mut long_attachment = valid.clone();
        long_attachment.attachment_name = Some("a".repeat(MAX_PIN_ATTACHMENT_CHARS + 1));
        assert!(validate_pin_snapshot(&long_attachment).is_err());
    }

    #[test]
    fn pin_limit_is_per_room() {
        let connection = memory();
        for index in 0..MAX_PINS_PER_ROOM {
            connection
                .execute(
                    "INSERT INTO pins
                         (room_id, message_id, pinned_at, at, user_id, author_name, text)
                     VALUES ('room', ?1, 1, 1, 'u1', 'Аня', 'text')",
                    params![format!("m{index}")],
                )
                .unwrap();
        }
        assert!(ensure_pin_limit(&connection, "room").is_err());
        assert!(ensure_pin_limit(&connection, "other-room").is_ok());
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

    #[test]
    fn pins_roundtrip_order_idempotency_and_unpin() {
        let mut connection = memory();
        let first = valid_pin();
        let mut second = valid_pin();
        second.message_id = "message-2".into();
        second.pinned_at = 300;
        second.text = "Второе".into();

        pin_message(&mut connection, "room", &first).unwrap();
        pin_message(&mut connection, "room", &second).unwrap();

        let mut stale = first.clone();
        stale.pinned_at = 400;
        stale.text = "Не должно перезаписаться".into();
        pin_message(&mut connection, "room", &stale).unwrap();

        let pins = list_pins(&connection, "room").unwrap();
        assert_eq!(pins.len(), 2);
        assert_eq!(pins[0].message_id, "message-2");
        assert_eq!(pins[1], first);
        assert_eq!(pin_count(&connection, "room").unwrap(), 2);
        assert!(list_pins(&connection, "other-room").unwrap().is_empty());

        let json = serde_json::to_value(&pins[0]).unwrap();
        assert_eq!(json["messageId"], "message-2");
        assert_eq!(json["pinnedAt"], 300);
        assert_eq!(json["authorName"], "Аня");

        assert_eq!(unpin_message(&connection, "room", "message-1").unwrap(), 1);
        assert_eq!(unpin_message(&connection, "room", "message-1").unwrap(), 0);
        assert!(unpin_message(&connection, "room", "bad id").is_err());
        assert_eq!(list_pins(&connection, "room").unwrap().len(), 1);
    }

    #[test]
    fn pins_are_isolated_by_room_and_survive_history_clear() {
        let mut connection = memory();
        let first = valid_pin();
        let mut other = valid_pin();
        other.pinned_at = 500;
        other.text = "Другая комната".into();

        pin_message(&mut connection, "room", &first).unwrap();
        pin_message(&mut connection, "other-room", &other).unwrap();
        connection
            .execute("DELETE FROM messages WHERE room_id = 'room'", [])
            .unwrap();

        let pins = list_pins(&connection, "room").unwrap();
        assert_eq!(pins, vec![first]);
        assert_eq!(list_pins(&connection, "other-room").unwrap(), vec![other]);
    }

    #[test]
    fn pin_limit_applies_only_to_new_pins() {
        let mut connection = memory();
        for index in 0..MAX_PINS_PER_ROOM {
            let mut pin = valid_pin();
            pin.message_id = format!("m{index}");
            pin.pinned_at = 1000 + index;
            pin_message(&mut connection, "room", &pin).unwrap();
        }

        let mut overflow = valid_pin();
        overflow.message_id = format!("m{MAX_PINS_PER_ROOM}");
        let error = pin_message(&mut connection, "room", &overflow).unwrap_err();
        assert!(error.contains("limit"));
        assert_eq!(pin_count(&connection, "room").unwrap(), MAX_PINS_PER_ROOM);

        let mut duplicate = valid_pin();
        duplicate.message_id = "m0".into();
        duplicate.pinned_at = 9999;
        assert!(pin_message(&mut connection, "room", &duplicate).is_ok());

        assert!(pin_message(&mut connection, "other-room", &overflow).is_ok());
        assert_eq!(pin_count(&connection, "other-room").unwrap(), 1);
    }

    #[test]
    fn pin_message_validates_before_inserting() {
        let mut connection = memory();
        let mut invalid = valid_pin();
        invalid.text = "  ".into();
        assert!(pin_message(&mut connection, "room", &invalid).is_err());
        assert_eq!(pin_count(&connection, "room").unwrap(), 0);
        assert!(pin_message(&mut connection, "../room", &valid_pin()).is_err());
        assert_eq!(pin_count(&connection, "room").unwrap(), 0);
    }

    #[test]
    fn pins_handle_special_characters_and_ids() {
        let mut connection = memory();
        let mut pin = valid_pin();
        pin.message_id = "../weird:\"id\\{}[]".into();
        pin.user_id = "user/..\"\\".into();
        pin.author_name = "  Аня 🦜  ".into();
        pin.text = "Привет\nмир\t🦜".into();
        pin.attachment_name = Some("  фото \"1\".PNG  ".into());
        pin.attachment_mime = Some("image/png".into());

        pin_message(&mut connection, "room", &pin).unwrap();
        let pins = list_pins(&connection, "room").unwrap();
        assert_eq!(pins.len(), 1);
        assert_eq!(pins[0].message_id, pin.message_id);
        assert_eq!(pins[0].user_id, pin.user_id);
        assert_eq!(pins[0].author_name, "Аня 🦜");
        assert_eq!(pins[0].text, pin.text);
        assert_eq!(pins[0].attachment_name.as_deref(), Some("фото \"1\".PNG"));

        let json = serde_json::to_string(&pins).unwrap();
        assert!(json.contains("messageId"));
        assert!(json.contains("Аня"));

        assert_eq!(
            unpin_message(&connection, "room", &pin.message_id).unwrap(),
            1
        );
        assert!(list_pins(&connection, "room").unwrap().is_empty());
    }

    fn insert_context_message(connection: &Connection, id: &str, at: i64) {
        let body = format!(r#"{{"id":"{id}","at":{at},"text":"{id}"}}"#);
        connection
            .execute(
                "INSERT INTO messages (id, room_id, at, body) VALUES (?1, 'room', ?2, ?3)",
                params![id, at, body],
            )
            .expect("insert context message");
    }

    fn context_ids(context: &HistoryContext) -> Vec<String> {
        context
            .records
            .iter()
            .map(|body| {
                serde_json::from_str::<Value>(body)
                    .unwrap()
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap()
                    .to_string()
            })
            .collect()
    }

    #[test]
    fn context_returns_occurrences_around_target_with_tie_break() {
        let connection = memory();
        insert_context_message(&connection, "a", 10);
        insert_context_message(&connection, "b", 20);
        insert_context_message(&connection, "c", 20);
        insert_context_message(&connection, "d", 20);
        insert_context_message(&connection, "e", 30);

        let around_d = context_around(&connection, "room", "d", 2, 1)
            .unwrap()
            .expect("context");
        assert_eq!(context_ids(&around_d), vec!["b", "c", "d", "e"]);
        assert!(around_d.has_older);
        assert!(!around_d.has_newer);

        let around_b = context_around(&connection, "room", "b", 0, 10)
            .unwrap()
            .expect("context");
        assert_eq!(context_ids(&around_b), vec!["b", "c", "d", "e"]);
        assert!(around_b.has_older);
        assert!(!around_b.has_newer);

        let around_a = context_around(&connection, "room", "a", 0, 10)
            .unwrap()
            .expect("context");
        assert_eq!(context_ids(&around_a), vec!["a", "b", "c", "d", "e"]);
        assert!(!around_a.has_older);
        assert!(!around_a.has_newer);

        let around_b_limited = context_around(&connection, "room", "b", 0, 1)
            .unwrap()
            .expect("context");
        assert_eq!(context_ids(&around_b_limited), vec!["b", "c"]);
        assert!(around_b_limited.has_newer);
    }

    #[test]
    fn context_handles_missing_and_zero_neighbours() {
        let connection = memory();
        insert_context_message(&connection, "a", 10);
        insert_context_message(&connection, "b", 20);

        assert!(
            context_around(&connection, "room", "missing", 100, 100)
                .unwrap()
                .is_none()
        );
        assert!(context_around(&connection, "../room", "a", 100, 100).is_err());
        assert!(context_around(&connection, "room", "bad id", 100, 100).is_err());

        let only = context_around(&connection, "room", "a", 0, 0)
            .unwrap()
            .expect("context");
        assert_eq!(context_ids(&only), vec!["a"]);
        assert!(!only.has_older);
        assert!(only.has_newer);
    }

    fn insert_search_message(
        connection: &Connection,
        room: &str,
        id: &str,
        at: i64,
        text: &str,
        name: &str,
        attachment: Option<&str>,
    ) {
        let mut value = serde_json::json!({
            "id": id,
            "at": at,
            "text": text,
            "userId": format!("user-{id}"),
            "name": name,
        });
        if let Some(attachment_name) = attachment {
            value["attachment"] = serde_json::json!({
                "name": attachment_name,
                "mime": "image/png",
                "size": 1,
                "width": 1,
                "height": 1,
                "sha256": "a".repeat(64),
            });
        }
        let body = value.to_string();
        let search_text = search_text_from_body(&body);
        connection
            .execute(
                "INSERT INTO messages (id, room_id, at, body, search_text)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, room, at, body, search_text],
            )
            .expect("insert search message");
    }

    fn search_ids(result: &HistorySearch) -> Vec<String> {
        result
            .records
            .iter()
            .map(|body| {
                serde_json::from_str::<Value>(body)
                    .unwrap()
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap()
                    .to_string()
            })
            .collect()
    }

    #[test]
    fn search_finds_text_author_and_attachment_case_insensitively() {
        let connection = memory();
        insert_search_message(
            &connection,
            "room",
            "m1",
            100,
            "Привет Мир",
            "Аня",
            Some("Фото.PNG"),
        );
        insert_search_message(
            &connection,
            "room",
            "m2",
            200,
            "hello world",
            "Bob",
            Some("Cat.JPG"),
        );
        insert_search_message(
            &connection,
            "room",
            "m3",
            300,
            "100%% __test__",
            "Аня",
            None,
        );
        insert_search_message(&connection, "other", "x1", 400, "Привет Мир", "Аня", None);

        let ids =
            |query: &str| search_ids(&search_messages(&connection, "room", query, 50, 0).unwrap());
        assert_eq!(ids("привет"), vec!["m1"]);
        assert_eq!(ids("ПРИВЕТ"), vec!["m1"]);
        assert_eq!(ids("мир"), vec!["m1"]);
        assert_eq!(ids("аня"), vec!["m3", "m1"]);
        assert_eq!(ids("фото"), vec!["m1"]);
        assert_eq!(ids("cat.jpg"), vec!["m2"]);
        assert_eq!(ids("%%"), vec!["m3"]);
        assert_eq!(ids("__"), vec!["m3"]);
        assert_eq!(ids("hello"), vec!["m2"]);
        assert!(ids("missing").is_empty());
    }

    #[test]
    fn search_paginates_and_does_not_cross_field_boundaries() {
        let connection = memory();
        insert_search_message(&connection, "room", "m1", 100, "alpha", "Аня", None);
        insert_search_message(&connection, "room", "m2", 200, "alpha two", "Аня", None);
        insert_search_message(&connection, "room", "m3", 300, "alpha three", "Аня", None);

        let first = search_messages(&connection, "room", "alpha", 2, 0).unwrap();
        assert_eq!(search_ids(&first), vec!["m3", "m2"]);
        assert!(first.has_more);
        let second = search_messages(&connection, "room", "alpha", 2, 2).unwrap();
        assert_eq!(search_ids(&second), vec!["m1"]);
        assert!(!second.has_more);

        // Fields are joined with a newline that the query validation rejects.
        assert!(search_messages(&connection, "room", "alpha\nАня", 50, 0).is_err());
    }

    #[test]
    fn search_validates_query_room_and_limits() {
        let connection = memory();
        insert_search_message(&connection, "room", "m1", 100, "hello", "Bob", None);

        for query in ["", "a", " a ", "bad\nquery", &"x".repeat(201)] {
            assert!(search_messages(&connection, "room", query, 50, 0).is_err());
        }
        assert!(search_messages(&connection, "../room", "hello", 50, 0).is_err());
        assert!(search_messages(&connection, "room", &"x".repeat(200), 50, 0).is_ok());

        let clamped = search_messages(&connection, "room", "hello", 0, 0).unwrap();
        assert_eq!(search_ids(&clamped), vec!["m1"]);
    }
}
