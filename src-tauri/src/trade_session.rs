//! LazyPoe2 up to 0.3.34 could keep a trade-site login, only used to travel to a seller's hideout
//! from the overlay. That function is gone: the file left by an older version is deleted at
//! startup, without being read.

use std::io::ErrorKind;
use std::path::Path;

use tauri::{AppHandle, Manager};

/// The saved login, and what a write cut short may have left beside it.
const OLD_FILES: [&str; 2] = ["trade-login.bin", "trade-login.bin.tmp"];

pub fn delete_old_login(app: &AppHandle) {
    let Ok(dir) = app.path().app_config_dir() else { return };
    match delete_in(&dir) {
        Ok(true) => crate::log::line("Old trade-site login deleted: it is no longer used."),
        Ok(false) => {}
        Err(e) => crate::log::line(format!("Old trade-site login NOT deleted: {e}")),
    }
}

/// Whether there was one to delete.
fn delete_in(dir: &Path) -> std::io::Result<bool> {
    let mut deleted = false;
    for name in OLD_FILES {
        match std::fs::remove_file(dir.join(name)) {
            Ok(()) => deleted = true,
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => return Err(e),
        }
    }
    Ok(deleted)
}

#[cfg(test)]
mod tests {
    use super::delete_in;

    #[test]
    fn only_the_old_login_is_deleted() {
        let dir = std::env::temp_dir().join(format!("lazypoe2-old-login-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for name in ["trade-login.bin", "trade-login.bin.tmp", "settings.json", "saved.json"] {
            std::fs::write(dir.join(name), b"synthetic").unwrap();
        }
        assert!(delete_in(&dir).unwrap());
        let mut left: Vec<_> = std::fs::read_dir(&dir).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap()).collect();
        left.sort();
        assert_eq!(left, ["saved.json", "settings.json"]);
        // Nothing left to delete: no error at the next start.
        assert!(!delete_in(&dir).unwrap());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
