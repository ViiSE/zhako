use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

mod history_db;

const MAX_BLOB_BYTES: u64 = 10 * 1024 * 1024;
const MAX_MUSIC_BYTES: u64 = 50 * 1024 * 1024;
const MAX_DATA_BYTES: u64 = 200 * 1024 * 1024;
const MAX_HISTORY_LINE_BYTES: usize = 1024 * 1024;
const MAX_HISTORY_TOTAL_BYTES: usize = 50 * 1024 * 1024;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SettingsPath {
    path: String,
    portable: bool,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct AppPaths {
    settings: String,
    data_dir: String,
    portable: bool,
}

/// Prefer files next to the executable so a portable copy keeps its settings
/// and history. Fall back to the per-user app data directory when the exe
/// lives in a read-only location (Program Files, a locked USB stick, etc.).
fn resolve_paths(app: &tauri::AppHandle) -> Result<(PathBuf, PathBuf, bool), String> {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let probe = dir.join(".zhako-write-test");
            let writable = OpenOptions::new()
                .create(true)
                .write(true)
                .truncate(true)
                .open(&probe)
                .is_ok();
            if writable {
                let _ = fs::remove_file(&probe);
                return Ok((
                    dir.join("zhako-settings.json"),
                    dir.join("zhako-data"),
                    true,
                ));
            }
        }
    }

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("cannot resolve app data directory: {error}"))?;
    fs::create_dir_all(&dir)
        .map_err(|error| format!("cannot create app data directory: {error}"))?;
    Ok((dir.join("settings.json"), dir.join("data"), false))
}

pub(crate) fn data_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let (_, data, _) = resolve_paths(app)?;
    fs::create_dir_all(&data).map_err(|error| format!("cannot create data directory: {error}"))?;
    Ok(data)
}

/// One path segment only. This is the boundary between untrusted renderer
/// input and the filesystem; separators, parent traversal and absolute paths
/// are rejected before any join().
pub(crate) fn safe_name(name: &str) -> Result<&str, String> {
    if name.is_empty() || name.len() > 200 {
        return Err("invalid file name".into());
    }
    if name.contains(['/', '\\', ':']) || name == "." || name.starts_with("..") {
        return Err("invalid file name".into());
    }

    let path = Path::new(name);
    let mut components = path.components();
    match components.next() {
        Some(Component::Normal(_)) if components.next().is_none() => Ok(name),
        _ => Err("invalid file name".into()),
    }
}

fn bucket_dir(app: &tauri::AppHandle, bucket: &str) -> Result<PathBuf, String> {
    let dir = match bucket {
        "attachments" | "avatars" | "sounds" | "user-sounds" | "music" => {
            data_root(app)?.join(bucket)
        }
        _ => return Err("unknown storage bucket".into()),
    };
    fs::create_dir_all(&dir)
        .map_err(|error| format!("cannot create storage directory: {error}"))?;
    Ok(dir)
}

fn history_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = data_root(app)?.join("history");
    fs::create_dir_all(&dir)
        .map_err(|error| format!("cannot create history directory: {error}"))?;
    Ok(dir)
}

fn directory_size(path: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    entries
        .filter_map(Result::ok)
        .map(|entry| {
            let path = entry.path();
            if path.is_dir() {
                directory_size(&path)
            } else {
                entry.metadata().map(|meta| meta.len()).unwrap_or(0)
            }
        })
        .sum()
}

fn write_atomic(path: &Path, data: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "invalid destination path".to_string())?;
    fs::create_dir_all(parent).map_err(|error| format!("cannot create directory: {error}"))?;

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_nanos())
        .unwrap_or(0);
    let temp = parent.join(format!(".zhako-{}-{stamp}.tmp", std::process::id()));

    let result = (|| -> Result<(), String> {
        let mut file = fs::File::create(&temp)
            .map_err(|error| format!("cannot create temporary file: {error}"))?;
        file.write_all(data)
            .map_err(|error| format!("cannot write temporary file: {error}"))?;
        file.flush()
            .map_err(|error| format!("cannot flush temporary file: {error}"))?;
        drop(file);

        // Windows rename does not replace an existing file.
        if path.exists() {
            fs::remove_file(path).map_err(|error| format!("cannot replace file: {error}"))?;
        }
        fs::rename(&temp, path).map_err(|error| format!("cannot commit file: {error}"))
    })();

    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

#[tauri::command]
fn settings_path(app: tauri::AppHandle) -> Result<SettingsPath, String> {
    let (path, _, portable) = resolve_paths(&app)?;
    Ok(SettingsPath {
        path: path.to_string_lossy().into_owned(),
        portable,
    })
}

#[tauri::command]
fn app_paths(app: tauri::AppHandle) -> Result<AppPaths, String> {
    let (settings, data_dir, portable) = resolve_paths(&app)?;
    fs::create_dir_all(&data_dir)
        .map_err(|error| format!("cannot create data directory: {error}"))?;
    Ok(AppPaths {
        settings: settings.to_string_lossy().into_owned(),
        data_dir: data_dir.to_string_lossy().into_owned(),
        portable,
    })
}

#[tauri::command]
fn blob_write(
    app: tauri::AppHandle,
    bucket: String,
    name: String,
    data: Vec<u8>,
) -> Result<String, String> {
    let name = safe_name(&name)?;
    if data.len() as u64 > MAX_BLOB_BYTES {
        return Err("file is too large".into());
    }

    let dir = bucket_dir(&app, &bucket)?;
    if directory_size(&dir).saturating_add(data.len() as u64) > MAX_DATA_BYTES {
        return Err("storage limit exceeded".into());
    }

    let path = dir.join(name);
    write_atomic(&path, &data)?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
fn blob_read(app: tauri::AppHandle, bucket: String, name: String) -> Result<Vec<u8>, String> {
    let name = safe_name(&name)?;
    let path = bucket_dir(&app, &bucket)?.join(name);
    let meta = fs::metadata(&path).map_err(|error| format!("cannot read file: {error}"))?;
    if meta.len() > MAX_BLOB_BYTES {
        return Err("file is too large".into());
    }
    fs::read(path).map_err(|error| format!("cannot read file: {error}"))
}

#[tauri::command]
fn blob_delete(app: tauri::AppHandle, bucket: String, name: String) -> Result<(), String> {
    let name = safe_name(&name)?;
    let path = bucket_dir(&app, &bucket)?.join(name);
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("cannot delete file: {error}")),
    }
}

#[tauri::command]
fn blob_list(app: tauri::AppHandle, bucket: String) -> Result<Vec<String>, String> {
    let dir = bucket_dir(&app, &bucket)?;
    let entries = match fs::read_dir(&dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("cannot list files: {error}")),
    };

    let mut names = Vec::new();
    for entry in entries.flatten() {
        if !entry.path().is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        if safe_name(&name).is_ok() {
            names.push(name);
        }
    }
    names.sort();
    Ok(names)
}

#[tauri::command]
fn sound_read(app: tauri::AppHandle, name: String) -> Result<Vec<u8>, String> {
    blob_read(app, "sounds".into(), name)
}

/// Music files can be up to 50 MB, so they use a raw IPC body instead of a
/// JSON byte array. The file name travels in the `x-file-name` header.
#[tauri::command]
fn music_write(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| "missing music file name".to_string())?;
    let name = safe_name(name)?;
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("expected raw music payload".into());
    };
    if data.len() as u64 > MAX_MUSIC_BYTES {
        return Err("music file is too large".into());
    }

    let dir = bucket_dir(&app, "music")?;
    if directory_size(&dir).saturating_add(data.len() as u64) > MAX_DATA_BYTES {
        return Err("music storage limit exceeded".into());
    }

    let path = dir.join(name);
    write_atomic(&path, data)?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
fn music_read(app: tauri::AppHandle, name: String) -> Result<tauri::ipc::Response, String> {
    let name = safe_name(&name)?;
    let path = bucket_dir(&app, "music")?.join(name);
    let meta = fs::metadata(&path).map_err(|error| format!("cannot read music file: {error}"))?;
    if meta.len() > MAX_MUSIC_BYTES {
        return Err("music file is too large".into());
    }
    let data = fs::read(path).map_err(|error| format!("cannot read music file: {error}"))?;
    Ok(tauri::ipc::Response::new(data))
}

#[tauri::command]
fn history_append(app: tauri::AppHandle, room: String, line: String) -> Result<(), String> {
    let room = safe_name(&room)?;
    if line.is_empty() || line.len() > MAX_HISTORY_LINE_BYTES {
        return Err("invalid history line".into());
    }
    if line.contains(['\n', '\r']) {
        return Err("history line must be a single line".into());
    }

    let path = history_dir(&app)?.join(format!("{room}.jsonl"));
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|error| format!("cannot open history: {error}"))?;
    writeln!(file, "{line}").map_err(|error| format!("cannot append history: {error}"))?;
    file.flush()
        .map_err(|error| format!("cannot flush history: {error}"))
}

#[tauri::command]
fn history_replace(app: tauri::AppHandle, room: String, lines: Vec<String>) -> Result<(), String> {
    let room = safe_name(&room)?;
    let mut data = String::new();
    for line in lines {
        if line.is_empty() || line.len() > MAX_HISTORY_LINE_BYTES {
            return Err("invalid history line".into());
        }
        if line.contains(['\n', '\r']) {
            return Err("history line must be a single line".into());
        }
        data.push_str(&line);
        data.push('\n');
        if data.len() > MAX_HISTORY_TOTAL_BYTES {
            return Err("history is too large".into());
        }
    }

    let path = history_dir(&app)?.join(format!("{room}.jsonl"));
    write_atomic(&path, data.as_bytes())
}

#[tauri::command]
fn history_read(app: tauri::AppHandle, room: String) -> Result<String, String> {
    let room = safe_name(&room)?;
    let path = history_dir(&app)?.join(format!("{room}.jsonl"));
    match fs::read_to_string(path) {
        Ok(value) => Ok(value),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(error) => Err(format!("cannot read history: {error}")),
    }
}

#[tauri::command]
fn history_clear(app: tauri::AppHandle, room: String) -> Result<(), String> {
    let room = safe_name(&room)?;
    let path = history_dir(&app)?.join(format!("{room}.jsonl"));
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("cannot clear history: {error}")),
    }
}

#[tauri::command]
fn history_clear_all(app: tauri::AppHandle) -> Result<(), String> {
    let dir = history_dir(&app)?;
    match fs::remove_dir_all(&dir) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("cannot clear history: {error}")),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // Single instance must be registered before every other plugin. The
    // deep-link feature forwards URLs opened by a second launch to the first
    // process and focuses its window.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            settings_path,
            app_paths,
            blob_write,
            blob_read,
            blob_delete,
            blob_list,
            sound_read,
            music_write,
            music_read,
            history_append,
            history_replace,
            history_read,
            history_clear,
            history_clear_all,
            history_db::history_db_append,
            history_db::history_db_page,
            history_db::history_db_context,
            history_db::history_db_search,
            history_db::history_db_count,
            history_db::history_db_usage,
            history_db::history_db_trim,
            history_db::history_db_clear,
            history_db::history_db_pin,
            history_db::history_db_unpin,
            history_db::history_db_pins,
            history_db::history_db_pin_count,
            history_db::history_db_migrate
        ])
        .setup(|app| {
            // A portable exe is not installed, so associate the scheme at
            // runtime. Windows/Linux only; macOS requires a bundled app.
            #[cfg(any(windows, target_os = "linux"))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                if let Err(error) = app.deep_link().register_all() {
                    eprintln!("[zhako] deep-link registration failed: {error}");
                }
            }
            let _ = app;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_name_allows_one_plain_segment() {
        assert!(safe_name("abc.webm").is_ok());
        assert!(safe_name("звук 1.ogg").is_ok());
        assert!(safe_name("..hidden").is_err());
        assert!(safe_name("../secret").is_err());
        assert!(safe_name("a/b").is_err());
        assert!(safe_name(r"a\\b").is_err());
        assert!(safe_name("C:\\secret").is_err());
        assert!(safe_name("").is_err());
    }

    #[test]
    fn atomic_write_replaces_existing_file() {
        let dir = std::env::temp_dir().join(format!("zhako-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let path = dir.join("nested").join("file.txt");

        write_atomic(&path, b"first").unwrap();
        write_atomic(&path, b"second").unwrap();

        assert_eq!(fs::read_to_string(&path).unwrap(), "second");
        let _ = fs::remove_dir_all(&dir);
    }
}
