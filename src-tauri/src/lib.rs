use std::fs::OpenOptions;
use tauri::Manager;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SettingsPath {
    path: String,
    portable: bool,
}

/// Prefer a settings file next to the executable so a portable copy keeps its
/// settings. Fall back to the per-user app data directory when the exe lives in
/// a read-only location (Program Files, a locked USB stick, etc.).
#[tauri::command]
fn settings_path(app: tauri::AppHandle) -> Result<SettingsPath, String> {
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
                let _ = std::fs::remove_file(&probe);
                return Ok(SettingsPath {
                    path: dir
                        .join("zhako-settings.json")
                        .to_string_lossy()
                        .into_owned(),
                    portable: true,
                });
            }
        }
    }

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("cannot resolve app data directory: {error}"))?;
    std::fs::create_dir_all(&dir)
        .map_err(|error| format!("cannot create app data directory: {error}"))?;
    Ok(SettingsPath {
        path: dir.join("settings.json").to_string_lossy().into_owned(),
        portable: false,
    })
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
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![settings_path])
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
