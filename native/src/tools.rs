use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{self, Read},
    path::{Path, PathBuf},
};

pub fn sha256(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buffer = [0u8; 65536];
    loop {
        let count = file.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        hash.update(&buffer[..count]);
    }
    Ok(format!("{:x}", hash.finalize()))
}

pub fn resolve(directory: &Path, name: &str) -> Result<PathBuf, String> {
    if !matches!(name, "ffmpeg" | "ffprobe") {
        return Err("Unknown media tool".into());
    }
    let suffix = if cfg!(windows) { ".exe" } else { "" };
    let path = directory.join(format!("{name}{suffix}"));
    if !path.is_file() {
        return Err(format!("Bundled media tool missing: {}", path.display()));
    }
    let path = path.canonicalize().map_err(|e| e.to_string())?;
    let expected = match name {
        "ffmpeg" => option_env!("ENCODER_FFMPEG_SHA256"),
        "ffprobe" => option_env!("ENCODER_FFPROBE_SHA256"),
        _ => unreachable!(),
    };
    match expected {
        Some(digest) if sha256(&path).map_err(|e| e.to_string())? != digest => {
            return Err(format!(
                "Integrity check failed for {name}; reinstall the official application"
            ));
        }
        None if !cfg!(debug_assertions) => {
            return Err("Release core is missing its media-tool integrity pins".into());
        }
        _ => (),
    }
    Ok(path)
}

#[cfg(windows)]
pub fn contain_process_tree() -> io::Result<()> {
    use windows_sys::Win32::{
        Foundation::CloseHandle,
        System::{JobObjects::*, Threading::GetCurrentProcess},
    };
    // A non-inheritable job handle lives until this runner exits. Windows then
    // terminates its descendants even when the desktop forcefully cancels it.
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return Err(io::Error::last_os_error());
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const _,
            std::mem::size_of_val(&info) as u32,
        ) == 0
            || AssignProcessToJobObject(job, GetCurrentProcess()) == 0
        {
            let error = io::Error::last_os_error();
            CloseHandle(job);
            return Err(error);
        }
        // Intentionally owned by this process until OS teardown; never inherited.
        Ok(())
    }
}

#[cfg(not(windows))]
pub fn contain_process_tree() -> io::Result<()> {
    Ok(())
}
