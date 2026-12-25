//! Chromium cookies a desktop app keeps, decrypted as Chromium does on
//! Windows: AES-256-GCM under the DPAPI key in the app's Local State.
//! Reading is read-only; the database is never written.
use super::secrets::unseal_safe_storage;
use agent_hud_agents::Answer;
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use std::{path::Path, time::Duration};

struct Stored {
    encrypted: Vec<u8>,
    plain: String,
    version: i64,
}

/// The cookie `name` that the app whose data folder is `app` under
/// `app_data` keeps for `site`, decrypted.
pub(crate) fn app_cookie(app_data: &Path, app: &str, site: &str, name: &str) -> Answer<String> {
    let folders = cookie_folders(app_data, app);
    let Some(database) = folders.into_iter().find(|path| path.is_file()) else {
        return Answer::Missing;
    };
    let stored = match stored(&database, site, name) {
        Ok(Some(stored)) => stored,
        Ok(None) => return Answer::Missing,
        Err(()) => return Answer::Failed,
    };
    if stored.encrypted.is_empty() {
        return if stored.plain.is_empty() {
            Answer::Missing
        } else {
            Answer::Found(stored.plain)
        };
    }
    match unseal_safe_storage(app_data, app, &stored.encrypted) {
        Answer::Found(mut plain) => {
            if stored.version >= 24 {
                if plain.len() < 32 {
                    return Answer::Failed;
                }
                plain.drain(..32);
            }
            Answer::Found(plain)
        }
        other => other,
    }
}

fn cookie_folders(app_data: &Path, app: &str) -> Vec<std::path::PathBuf> {
    let mut bases = vec![app_data.join(app)];
    if app == "Claude" {
        if let Ok(home) = super::home_dir() {
            let env = std::env::vars().collect::<crate::os::Environment>();
            bases.extend(super::claude_desktop_bases(&home, &env));
        }
    }
    bases
        .into_iter()
        .flat_map(|folder| {
            ["Network/Cookies", "Cookies"]
                .into_iter()
                .map(move |file| folder.join(file))
        })
        .collect()
}

fn stored(database: &Path, site: &str, name: &str) -> Result<Option<Stored>, ()> {
    let connection = Connection::open_with_flags(
        database,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|_| ())?;
    connection
        .busy_timeout(Duration::from_secs(1))
        .map_err(|_| ())?;
    let version = connection
        .query_row(
            "SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'version'",
            [],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0);
    let now = (chrono::Utc::now().timestamp() + 11_644_473_600) * 1_000_000;
    connection
        .query_row(
            "SELECT encrypted_value, value FROM cookies \
             WHERE host_key IN (?1, ?2) AND name = ?3 AND (expires_utc = 0 OR expires_utc > ?4) \
             ORDER BY length(host_key) DESC LIMIT 1",
            rusqlite::params![site, format!(".{site}"), name, now],
            |row| {
                Ok(Stored {
                    encrypted: row.get(0)?,
                    plain: row.get(1)?,
                    version,
                })
            },
        )
        .optional()
        .map_err(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_cookie_database_is_missing() {
        let temp = tempfile::tempdir().unwrap();
        assert_eq!(
            app_cookie(temp.path(), "Example", "example.com", "plain"),
            Answer::Missing
        );
    }
}
