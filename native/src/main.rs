use encoder_core::{policy, tools};
use serde::Deserialize;
use std::{
    io::{self, Read},
    path::Path,
    process::{Command, Stdio},
};

#[derive(Deserialize)]
struct OptionsRequest {
    settings: policy::EncodingOptions,
    encoder: String,
    #[serde(default)]
    attempt: u32,
    #[serde(default)]
    bitrate: u64,
}

fn main() {
    if let Err(error) = execute() {
        eprintln!("Encoder core: {error}");
        std::process::exit(1);
    }
}

fn execute() -> Result<(), String> {
    let mut args = std::env::args_os().skip(1);
    let command = args.next().ok_or("Missing command")?;
    match command.to_str() {
        Some("version") => println!("encoder-core {} protocol=1", env!("CARGO_PKG_VERSION")),
        Some("options" | "plan") => {
            let mut input = String::new();
            io::stdin()
                .take(1024 * 1024)
                .read_to_string(&mut input)
                .map_err(|e| e.to_string())?;
            let output = if command == "options" {
                let request: OptionsRequest =
                    serde_json::from_str(&input).map_err(|e| e.to_string())?;
                serde_json::to_string(&policy::encoder_options(
                    &request.settings,
                    &request.encoder,
                    request.attempt,
                    request.bitrate,
                )?)
            } else {
                let request = serde_json::from_str(&input).map_err(|e| e.to_string())?;
                serde_json::to_string(&policy::plan(&request)?)
            }
            .map_err(|e| e.to_string())?;
            println!("{output}");
        }
        Some("hash") => {
            let path = args.next().ok_or("Missing file")?;
            println!(
                "{}",
                tools::sha256(Path::new(&path)).map_err(|e| e.to_string())?
            );
        }
        Some("run") => {
            let directory = args.next().ok_or("Missing media directory")?;
            let name = args.next().ok_or("Missing tool name")?;
            let path = tools::resolve(
                Path::new(&directory),
                name.to_str().ok_or("Invalid tool name")?,
            )?;
            if args.next().as_deref() != Some(std::ffi::OsStr::new("--")) {
                return Err("Expected argument separator".into());
            }
            tools::contain_process_tree().map_err(|e| e.to_string())?;
            let mut child = Command::new(path);
            child
                .args(args)
                .stdin(Stdio::null())
                .stdout(Stdio::inherit())
                .stderr(Stdio::inherit());
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                child.creation_flags(0x08000000); // CREATE_NO_WINDOW
            }
            let status = child.status().map_err(|e| e.to_string())?;
            std::process::exit(status.code().unwrap_or(1));
        }
        _ => return Err("Unknown command".into()),
    }
    Ok(())
}
