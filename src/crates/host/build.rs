//! Windows host tests link Tauri/Win32 GUI code that imports
//! `TaskDialogIndirect` from Common Controls v6. Without an application
//! manifest the loader binds System32 `comctl32.dll` v5, which does not
//! export that entry point, and the test process exits with
//! `STATUS_ENTRYPOINT_NOT_FOUND`. The same tests also need
//! `WebView2Loader.dll` beside the binary.
use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
};

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=windows.manifest");
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    embed_windows_manifest();
    copy_webview2_loader();
}

fn embed_windows_manifest() {
    let manifest = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap()).join("windows.manifest");
    let target = env::var("TARGET").unwrap_or_default();
    if target.contains("windows-gnu") {
        let out = PathBuf::from(env::var("OUT_DIR").unwrap());
        let rc = out.join("windows_manifest.rc");
        let obj = out.join("windows_manifest.o");
        let manifest_rc = manifest.display().to_string().replace('\\', "/");
        fs::write(&rc, format!("1 24 \"{manifest_rc}\"\n"))
            .expect("write windows manifest resource");
        let windres = env::var("WINDRES").unwrap_or_else(|_| "windres".into());
        let status = Command::new(&windres)
            .args(["-O", "coff", "-o"])
            .arg(&obj)
            .arg(&rc)
            .status()
            .unwrap_or_else(|error| panic!("run {windres}: {error}"));
        assert!(
            status.success(),
            "{windres} failed to embed the Windows manifest"
        );
        println!(
            "cargo:rustc-link-arg={}",
            obj.display().to_string().replace('\\', "/")
        );
        return;
    }
    println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
    println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", manifest.display());
}

fn copy_webview2_loader() {
    let Some(dll) = find_webview2_loader() else {
        return;
    };
    let out = PathBuf::from(env::var("OUT_DIR").unwrap());
    let Some(profile_dir) = out.ancestors().nth(3) else {
        return;
    };
    let deps = profile_dir.join("deps");
    let _ = fs::create_dir_all(&deps);
    let _ = fs::copy(&dll, profile_dir.join("WebView2Loader.dll"));
    let _ = fs::copy(&dll, deps.join("WebView2Loader.dll"));
}

fn find_webview2_loader() -> Option<PathBuf> {
    let arch = match env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
        Ok("x86_64") => "x64",
        Ok("x86") => "x86",
        Ok("aarch64") => "arm64",
        _ => return None,
    };
    let out = PathBuf::from(env::var("OUT_DIR").ok()?);
    let profile_dir = out.ancestors().nth(3)?;
    if let Some(found) = find_in_build_dir(&profile_dir.join("build"), arch) {
        return Some(found);
    }
    let cargo_home = env::var_os("CARGO_HOME")
        .map(PathBuf::from)
        .or_else(|| env::var_os("USERPROFILE").map(|home| PathBuf::from(home).join(".cargo")))?;
    let registry = cargo_home.join("registry").join("src");
    let versions = fs::read_dir(registry).ok()?;
    for index in versions.flatten() {
        let candidate = index
            .path()
            .join("webview2-com-sys-0.39.1")
            .join(arch)
            .join("WebView2Loader.dll");
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn find_in_build_dir(build: &Path, arch: &str) -> Option<PathBuf> {
    let entries = fs::read_dir(build).ok()?;
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if !name.starts_with("webview2-com-sys-") {
            continue;
        }
        let dll = entry
            .path()
            .join("out")
            .join(arch)
            .join("WebView2Loader.dll");
        if dll.is_file() {
            return Some(dll);
        }
    }
    None
}
