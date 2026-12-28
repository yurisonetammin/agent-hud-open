//! Windows process ancestry through the tool-help snapshot and the limited
//! information a process handle gives, as Antigravity's discovery reads it
//! (`antigravity.rs`): a PowerShell/CIM probe took seconds on some machines,
//! longer than a client's hook may wait. Read only this user's parents, stop at
//! a reused PID, and never read process environments.
use super::super::ProcessAncestor;
use super::antigravity::{command_line, image_path, sid, token_user};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, INVALID_HANDLE_VALUE},
    Security::EqualSid,
    System::{
        Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        },
        Threading::{GetCurrentProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
    },
};

/// The processes above `pid` that belong to the same application folder as
/// it, nearest first. Cursor's helpers share `Cursor.exe` in one folder, so
/// an MCP relay started by one helper and a hook started by another meet at
/// the main process. Empty when `pid` cannot be read, is not this user's, or
/// a parent left that folder. Start times catch a reused PID.
pub(crate) fn app_ancestors(pid: u32) -> Vec<u32> {
    let Some(me) = token_user(unsafe { GetCurrentProcess() }) else {
        return Vec::new();
    };
    let Some(root) = image_of(pid).and_then(|path| application_folder(&path)) else {
        return Vec::new();
    };
    let Some(parents) = process_parents() else {
        return Vec::new();
    };
    let mut child = pid;
    let mut child_started = match i32::try_from(pid).ok().and_then(process_start) {
        Some(started) => started,
        None => return Vec::new(),
    };
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    while result.len() < 16 {
        let Some(&parent) = parents.get(&child) else {
            break;
        };
        if parent == 0 || !seen.insert(parent) {
            break;
        }
        let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, parent) };
        if handle.is_null() {
            break;
        }
        let handle = ProcessHandle(handle);
        let Some(started) = creation_unix_seconds(handle.0) else {
            break;
        };
        if started > child_started {
            break;
        }
        let Some(owner) = token_user(handle.0) else {
            break;
        };
        if unsafe { EqualSid(sid(&owner), sid(&me)) } == 0 {
            break;
        }
        let Some(executable) = image_path(handle.0).filter(|path| !path.is_empty()) else {
            break;
        };
        if application_folder(Path::new(&executable)).as_ref() != Some(&root) {
            break;
        }
        result.push(parent);
        child = parent;
        child_started = started;
    }
    result
}

fn application_folder(path: &Path) -> Option<PathBuf> {
    path.parent()
        .filter(|folder| !folder.as_os_str().is_empty())
        .map(Path::to_path_buf)
}

fn image_of(pid: u32) -> Option<PathBuf> {
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if handle.is_null() {
        return None;
    }
    let handle = ProcessHandle(handle);
    image_path(handle.0)
        .filter(|path| !path.is_empty())
        .map(PathBuf::from)
}

fn process_parents() -> Option<HashMap<u32, u32>> {
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snapshot == INVALID_HANDLE_VALUE || snapshot.is_null() {
        return None;
    }
    let mut entry: PROCESSENTRY32W = unsafe { std::mem::zeroed() };
    entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
    let mut parents = HashMap::new();
    let mut more = unsafe { Process32FirstW(snapshot, &mut entry) } != 0;
    while more {
        parents.insert(entry.th32ProcessID, entry.th32ParentProcessID);
        more = unsafe { Process32NextW(snapshot, &mut entry) } != 0;
    }
    unsafe { CloseHandle(snapshot) };
    Some(parents)
}

/// The hook's parent processes, nearest first, up to 16 or the first one that
/// is not this user's, cannot be opened, started after its child (a reused
/// PID) or whose image path or command line cannot be read.
pub(crate) fn parent_processes() -> Vec<ProcessAncestor> {
    parents_of(std::process::id())
}

pub(crate) fn parents_of(pid: u32) -> Vec<ProcessAncestor> {
    let Some(me) = token_user(unsafe { GetCurrentProcess() }) else {
        return Vec::new();
    };
    let Some(mut child_started) = i32::try_from(pid).ok().and_then(process_start) else {
        return Vec::new();
    };
    let mut parents = HashMap::new();
    // SAFETY: a process snapshot takes no pointers; the handle is closed below.
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snapshot == INVALID_HANDLE_VALUE || snapshot.is_null() {
        return Vec::new();
    }
    // SAFETY: PROCESSENTRY32W is plain data; dwSize is set before first use.
    let mut entry: PROCESSENTRY32W = unsafe { std::mem::zeroed() };
    entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
    // SAFETY: `entry` is a valid, sized PROCESSENTRY32W for the snapshot.
    let mut more = unsafe { Process32FirstW(snapshot, &mut entry) } != 0;
    while more {
        parents.insert(entry.th32ProcessID, entry.th32ParentProcessID);
        // SAFETY: as above.
        more = unsafe { Process32NextW(snapshot, &mut entry) } != 0;
    }
    // SAFETY: the snapshot handle is owned here and closed once.
    unsafe { CloseHandle(snapshot) };
    let mut child = pid;
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    while result.len() < 16 {
        let Some(&parent) = parents.get(&child) else {
            break;
        };
        if parent == 0 || !seen.insert(parent) {
            break;
        }
        // SAFETY: OpenProcess only requests limited query access to `parent`.
        let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, parent) };
        if handle.is_null() {
            break;
        }
        let handle = ProcessHandle(handle);
        let Some(started) = creation_unix_seconds(handle.0) else {
            break;
        };
        // A parent that started after its child is a reused PID, not its parent.
        if started > child_started {
            break;
        }
        let Some(owner) = token_user(handle.0) else {
            break;
        };
        // SAFETY: each call points at a SID inside a TOKEN_USER buffer it owns.
        if unsafe { EqualSid(sid(&owner), sid(&me)) } == 0 {
            break;
        }
        let Some(executable) = image_path(handle.0).filter(|path| !path.is_empty()) else {
            break;
        };
        let Some(command) = command_line(handle.0).filter(|line| !line.is_empty()) else {
            break;
        };
        let Some(arguments) = arguments(&command) else {
            break;
        };
        result.push(ProcessAncestor {
            pid: Some(parent),
            executable: PathBuf::from(executable),
            arguments,
            bundle: None,
        });
        child = parent;
        child_started = started;
    }
    result
}

/// Decode the command line using Windows' native quoting rules.
fn arguments(command: &str) -> Option<Vec<String>> {
    use windows_sys::Win32::Foundation::LocalFree;
    #[link(name = "shell32")]
    unsafe extern "system" {
        fn CommandLineToArgvW(command: *const u16, count: *mut i32) -> *mut *mut u16;
    }
    if command.is_empty() || command.contains('\0') {
        return None;
    }
    let command = command.encode_utf16().chain(Some(0)).collect::<Vec<_>>();
    let mut count = 0;
    let values = unsafe { CommandLineToArgvW(command.as_ptr(), &mut count) };
    if values.is_null() {
        return None;
    }
    let mut result = Vec::new();
    for index in 0..count {
        let value = unsafe { *values.add(index as usize) };
        let mut length = 0;
        unsafe {
            while *value.add(length) != 0 {
                length += 1;
            }
            result.push(String::from_utf16_lossy(std::slice::from_raw_parts(
                value, length,
            )));
        }
    }
    unsafe { LocalFree(values.cast()) };
    Some(result)
}

/// Another process's environment is not read on Windows. A daemon-served Codex
/// TUI therefore has no terminal target from a listening port.
pub(crate) fn codex_cli_on_port(
    _port: u16,
    _wanted_env: &[&str],
) -> Option<(Vec<String>, HashMap<String, String>)> {
    None
}

const WINDOWS_TO_UNIX_EPOCH_SECS: u64 = 11_644_473_600;
const TICKS_PER_SECOND: u64 = 10_000_000;

struct ProcessHandle(windows_sys::Win32::Foundation::HANDLE);
impl Drop for ProcessHandle {
    fn drop(&mut self) {
        // SAFETY: `self.0` is a valid non-null handle returned by OpenProcess.
        unsafe { windows_sys::Win32::Foundation::CloseHandle(self.0) };
    }
}

fn filetime_to_unix_seconds(ft: windows_sys::Win32::Foundation::FILETIME) -> Option<i64> {
    let ticks = ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64);
    let secs = ticks / TICKS_PER_SECOND;
    let unix = secs.checked_sub(WINDOWS_TO_UNIX_EPOCH_SECS)?;
    i64::try_from(unix).ok()
}

fn creation_unix_seconds(handle: windows_sys::Win32::Foundation::HANDLE) -> Option<i64> {
    use windows_sys::Win32::{Foundation::FILETIME, System::Threading::GetProcessTimes};
    let mut created = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    let mut exited = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    let mut kernel = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    let mut user = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    // SAFETY: `handle` is a valid process handle with PROCESS_QUERY_LIMITED_INFORMATION.
    let ok = unsafe { GetProcessTimes(handle, &mut created, &mut exited, &mut kernel, &mut user) };
    (ok != 0)
        .then(|| filetime_to_unix_seconds(created))
        .flatten()
}

fn handle_runs(handle: windows_sys::Win32::Foundation::HANDLE) -> bool {
    use windows_sys::Win32::{Foundation::WAIT_TIMEOUT, System::Threading::WaitForSingleObject};
    // SAFETY: `handle` is a valid process handle opened with SYNCHRONIZE.
    // Checking the handle's wait state avoids misclassifying a process whose
    // exit code happens to equal STILL_ACTIVE (259).
    unsafe { WaitForSingleObject(handle, 0) == WAIT_TIMEOUT }
}

/// Whether a process still runs on `pid` and started when `started` says (in
/// Unix seconds, +/- 2 s tolerance for PID-reuse checks). Matches Unix `pids`:
/// `pid <= 0` or an unopenable elevated/other-user process (`ERROR_ACCESS_DENIED`)
/// is taken on trust; exited or missing processes return `false`.
pub(crate) fn process_runs(pid: i32, started: Option<i64>) -> bool {
    use windows_sys::Win32::{
        Foundation::{GetLastError, ERROR_ACCESS_DENIED},
        System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE},
    };
    if pid <= 0 {
        return true;
    }
    // SAFETY: OpenProcess only requests limited query + wait access to `pid`.
    let handle = unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
            0,
            pid as u32,
        )
    };
    if handle.is_null() {
        return unsafe { GetLastError() } == ERROR_ACCESS_DENIED;
    }
    let handle = ProcessHandle(handle);
    if !handle_runs(handle.0) {
        return false;
    }
    match (started, creation_unix_seconds(handle.0)) {
        (Some(said), Some(began)) => (said - began).abs() <= 2,
        _ => true,
    }
}

/// When the running process on `pid` started, in Unix seconds.
pub(crate) fn process_start(pid: i32) -> Option<i64> {
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
    };
    if pid <= 0 {
        return None;
    }
    // SAFETY: OpenProcess only requests limited query + wait access to `pid`.
    let handle = unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
            0,
            pid as u32,
        )
    };
    if handle.is_null() {
        return None;
    }
    let handle = ProcessHandle(handle);
    if !handle_runs(handle.0) {
        return None;
    }
    creation_unix_seconds(handle.0)
}

/// The process on `pid`, told from any other that had or gets its pid by
/// when it started, in Unix seconds.
pub(crate) fn process_stamp(pid: u32) -> Option<String> {
    let started = process_start(i32::try_from(pid).ok()?)?;
    Some(format!("{pid}@{started}"))
}

/// Whether `pid` sits under a console or Windows Terminal. Windows has no
/// `/dev/tty`; a parent named as a known terminal host is the equivalent
/// evidence. A reused PID or another user's process is not a terminal.
pub(crate) fn terminal_io(pid: i32) -> bool {
    terminal_of(pid).is_some()
}

/// The terminal host above `pid`, when one is in the parent chain.
pub(crate) fn terminal_of(pid: i32) -> Option<std::path::PathBuf> {
    let pid = u32::try_from(pid).ok().filter(|pid| *pid > 0)?;
    let parents = process_parents()?;
    let mut current = pid;
    let mut seen = HashSet::new();
    for _ in 0..16 {
        if !seen.insert(current) {
            break;
        }
        if let Some(path) = image_of(current) {
            if is_terminal_host(&path) {
                return Some(path);
            }
        }
        let parent = *parents.get(&current)?;
        if parent == 0 || parent == current {
            break;
        }
        current = parent;
    }
    None
}

fn is_terminal_host(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| {
            [
                "windowsterminal.exe",
                "openconsole.exe",
                "conhost.exe",
                "cmd.exe",
                "powershell.exe",
                "pwsh.exe",
                "wt.exe",
            ]
            .iter()
            .any(|host| name.eq_ignore_ascii_case(host))
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::{Command, Stdio};

    #[test]
    fn native_argv_preserves_unicode_spaces_empty_values_and_backslashes() {
        assert_eq!(
            arguments(
                r#""C:\Program Files\Claude\claude.exe" --model "模型 one" "" "C:\my project\\""# // l10n-ignore: test data
            ),
            Some(vec![
                r"C:\Program Files\Claude\claude.exe".into(),
                "--model".into(),
                "模型 one".into(), // l10n-ignore: test data
                "".into(),
                "C:\\my project\\".into(),
            ])
        );
        assert!(arguments("").is_none());
        assert!(arguments("codex\0daemon").is_none());
    }

    /// The chain is read without a shell: the child test process finds the
    /// test binary that started it, with its pid, and stops where its own
    /// user's processes end.
    #[test]
    fn ancestry_reads_the_same_user_parent_in_a_real_windows_process() {
        if std::env::var_os("AGENT_HUD_TEST_ANCESTRY_CHILD").is_some() {
            let started = std::time::Instant::now();
            let parents = parent_processes();
            eprintln!(
                "ancestry: read {} parents in {}ms",
                parents.len(),
                started.elapsed().as_millis()
            );
            let parent = parents
                .first()
                .expect("the same-user test parent must be visible");
            assert_eq!(
                parent.executable.canonicalize().unwrap(),
                std::env::current_exe().unwrap().canonicalize().unwrap()
            );
            assert!(parent.pid.is_some_and(|pid| pid > 0));
            assert!(!parent.arguments.is_empty());
            return;
        }
        let name = format!(
            "{}::ancestry_reads_the_same_user_parent_in_a_real_windows_process",
            module_path!().split_once("::").unwrap().1
        );
        let output = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", &name, "--nocapture"])
            .env("AGENT_HUD_TEST_ANCESTRY_CHILD", "1")
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "child status: {}\nstdout:\n{}\nstderr:\n{}",
            output.status,
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }

    #[test]
    fn app_ancestors_of_this_process_stay_in_its_folder_or_stop() {
        let mine = std::process::id();
        let ancestors = app_ancestors(mine);
        let root = std::env::current_exe()
            .ok()
            .and_then(|path| path.parent().map(Path::to_path_buf));
        for pid in &ancestors {
            let folder = image_of(*pid).and_then(|path| application_folder(&path));
            assert_eq!(folder, root, "pid {pid} left the test binary's folder");
        }
        assert!(app_ancestors(0).is_empty());
        assert!(app_ancestors(u32::MAX).is_empty());
    }

    #[test]
    fn filetime_converts_epoch_and_modern_timestamps() {
        use windows_sys::Win32::Foundation::FILETIME;
        let from_ticks = |ticks: u64| FILETIME {
            dwLowDateTime: ticks as u32,
            dwHighDateTime: (ticks >> 32) as u32,
        };
        assert_eq!(filetime_to_unix_seconds(from_ticks(0)), None);
        assert_eq!(
            filetime_to_unix_seconds(from_ticks(WINDOWS_TO_UNIX_EPOCH_SECS * TICKS_PER_SECOND)),
            Some(0)
        );
        let sample: u64 = 1_750_000_000;
        assert_eq!(
            filetime_to_unix_seconds(from_ticks(
                (WINDOWS_TO_UNIX_EPOCH_SECS + sample) * TICKS_PER_SECOND
            )),
            Some(sample as i64)
        );
    }

    #[test]
    fn a_pid_runs_while_its_process_does_and_started_when_said() {
        let own = std::process::id() as i32;
        let began = process_start(own).expect("current process start time is readable");
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64;
        assert!(began <= now + 2 && began >= now - 86_400, "began={began}");
        assert!(process_runs(own, None));
        assert!(process_runs(own, Some(began)), "the same process");
        assert!(process_runs(own, Some(began + 2)), "within tolerance");
        assert!(process_stamp(own as u32).is_some());
        assert!(process_stamp(u32::MAX).is_none());
        assert!(!process_runs(own, Some(began - 86_400)), "a reused pid");
        assert!(process_runs(0, None));
        assert!(process_runs(-1, None));
        assert_eq!(process_start(0), None);
        assert_eq!(process_start(-1), None);

        let system = std::env::var_os("SystemRoot").unwrap();
        let cmd = PathBuf::from(system).join("System32\\cmd.exe");
        for exit_code in [0i32, 259] {
            let mut child = Command::new(&cmd)
                .args(["/D", "/C", &format!("exit {exit_code}")])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            let pid = child.id() as i32;
            let status = child.wait().unwrap();
            assert_eq!(status.code(), Some(exit_code));
            // While `child` still holds the process handle (even with exit code 259 == STILL_ACTIVE):
            assert!(
                !process_runs(pid, None),
                "exited process ({exit_code}) with open handle"
            );
            assert_eq!(process_start(pid), None);
            // After closing the handle:
            drop(child);
            assert!(
                !process_runs(pid, None),
                "exited process ({exit_code}) after close"
            );
        }
    }

    #[test]
    fn a_console_host_counts_as_terminal_io_and_an_invalid_pid_does_not() {
        assert!(!terminal_io(0));
        assert!(!terminal_io(-1));
        assert!(terminal_of(0).is_none());
        let system = std::env::var_os("SystemRoot").unwrap();
        let cmd = PathBuf::from(system).join("System32\\cmd.exe");
        let mut child = Command::new(&cmd)
            .args(["/D", "/C", "ping -n 6 127.0.0.1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let pid = child.id() as i32;
        let terminal = terminal_of(pid);
        let io = terminal_io(pid);
        let _ = child.kill();
        let _ = child.wait();
        assert!(io, "cmd.exe should count as a terminal host");
        assert!(
            terminal
                .as_ref()
                .and_then(|path| path.file_name())
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.eq_ignore_ascii_case("cmd.exe")),
            "{terminal:?}"
        );
    }
}
