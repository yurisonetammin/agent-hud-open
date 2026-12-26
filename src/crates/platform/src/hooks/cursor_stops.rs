//! Cursor can replay a completed generation in another hook process.
//! Reserve the stop before touching the queue, even when the queue is empty.
use std::{fs, io, path::Path};

const RECENT: usize = 128;

pub(super) fn reserve(channel: &Path, key: &str, turn: &str, count: u64) -> io::Result<bool> {
    if turn.is_empty() || turn.len() > 512 {
        return Ok(false);
    }
    let dir = channel.join("cursor-stops");
    crate::os::private_directory(&dir).map_err(|_| io::Error::other("stop directory"))?;
    // Lock a separate file: atomic_json replaces the records file on every write.
    let guard = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join(format!("{key}.lock")))?;
    guard.lock()?;
    let records = dir.join(format!("{key}.json"));
    let mut recent: Vec<(String, u64)> = match fs::read(&records) {
        Ok(bytes) => serde_json::from_slice(&bytes)?,
        Err(error) if error.kind() == io::ErrorKind::NotFound => Vec::new(),
        Err(error) => return Err(error),
    };
    if recent.iter().any(|(id, n)| id == turn && *n == count) {
        return Ok(false);
    }
    recent.drain(..recent.len().saturating_sub(RECENT - 1));
    recent.push((turn.to_owned(), count));
    crate::delivery::atomic_json(&records, &recent)
        .map_err(|_| io::Error::other("stop reservation"))?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_winner_across_concurrent_callbacks_and_reopen() {
        let dir = tempfile::tempdir().unwrap();
        let path = &dir.path().join("data");
        std::thread::scope(|scope| {
            let jobs: Vec<_> = (0..8)
                .map(|_| scope.spawn(|| reserve(path, "c1", "generation", 0).unwrap()))
                .collect();
            assert_eq!(
                jobs.into_iter()
                    .map(|job| job.join().unwrap())
                    .filter(|ok| *ok)
                    .count(),
                1
            );
        });
        assert!(!reserve(path, "c1", "generation", 0).unwrap());
        assert!(reserve(path, "c2", "generation", 0).unwrap());
        assert!(reserve(path, "c1", "generation", 1).unwrap());
        assert!(reserve(path, "c1", "new", 0).unwrap());
        assert!(!reserve(path, "c1", "generation", 0).unwrap());
    }
}
