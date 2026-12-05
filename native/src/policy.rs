use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncodingOptions {
    pub codec: String,
    pub mode: String,
    #[serde(default)]
    pub auto_quality: bool,
    pub recommended_quality: Option<f64>,
}

pub fn encoder_options(
    settings: &EncodingOptions,
    encoder: &str,
    attempt: u32,
    bitrate: u64,
) -> Result<Vec<String>, String> {
    let allowed = [
        "libx264",
        "libx265",
        "h264_nvenc",
        "hevc_nvenc",
        "h264_amf",
        "hevc_amf",
        "h264_qsv",
        "hevc_qsv",
    ];
    if !allowed.contains(&encoder) {
        return Err("Unsupported encoder".into());
    }
    if settings.codec != "h264" && settings.codec != "hevc" {
        return Err("Unsupported codec".into());
    }
    let mut args: Vec<String> = [
        "-c:v",
        encoder,
        "-pix_fmt",
        "yuv420p",
        "-fps_mode",
        "passthrough",
    ]
    .map(String::from)
    .to_vec();
    let mut push = |values: &[&str]| args.extend(values.iter().map(|value| value.to_string()));
    if settings.mode == "lossless" {
        if encoder != "libx264" && encoder != "libx265" {
            return Err("Lossless mode requires a CPU encoder".into());
        }
        push(&["-preset", "fast"]);
        push(if settings.codec == "h264" {
            &["-crf", "0"]
        } else {
            &["-x265-params", "lossless=1"]
        });
        return Ok(args);
    }
    let nvenc = encoder.ends_with("_nvenc");
    let amf = encoder.ends_with("_amf");
    let qsv = encoder.ends_with("_qsv");
    if nvenc {
        push(&["-preset", "p5"]);
    } else if qsv {
        push(&["-preset", "medium"]);
    } else if !amf {
        push(&["-preset", if attempt > 0 { "slow" } else { "fast" }]);
    }
    let quality = if settings.auto_quality {
        settings
            .recommended_quality
            .filter(|q| q.is_finite() && *q != 0.0)
            .unwrap_or(18.0)
            .clamp(15.0, 22.0)
    } else {
        15.0
    }
    .to_string();
    if bitrate > 0 {
        push(&["-b:v", &bitrate.to_string()]);
        if nvenc {
            push(&["-rc", "vbr", "-spatial-aq", "1"]);
        }
    } else if nvenc {
        push(&["-rc", "vbr", "-cq", &quality, "-b:v", "0"]);
    } else if qsv {
        push(&["-global_quality", &quality]);
    } else if amf {
        push(&["-rc", "cqp", "-qp_i", &quality, "-qp_p", &quality]);
    } else {
        push(&["-crf", &quality]);
    }
    Ok(args)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceInfo {
    pub width: u32,
    pub height: u32,
    pub duration: f64,
    pub bytes: u64,
    pub audio_rate: f64,
    pub video_rate: Option<f64>,
    pub frame_rate: String,
    pub mode: String,
    pub target_mb: Option<f64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EncodingPlan {
    pub quality: u8,
    pub fps: f64,
    pub source_rate: f64,
    pub cap: Option<f64>,
    pub estimated_bytes: Option<f64>,
}

pub fn plan(source: &SourceInfo) -> Result<EncodingPlan, String> {
    if source.width == 0
        || source.height == 0
        || !source.duration.is_finite()
        || source.duration <= 0.0
    {
        return Err("Source dimensions and duration must be positive".into());
    }
    let rate = source
        .frame_rate
        .split_once('/')
        .and_then(|(n, d)| Some(n.parse::<f64>().ok()? / d.parse::<f64>().ok()?))
        .filter(|v| v.is_finite() && *v > 0.0)
        .unwrap_or(25.0);
    let source_rate = source
        .video_rate
        .filter(|v| v.is_finite() && *v > 0.0)
        .unwrap_or_else(|| {
            ((source.bytes as f64 * 8.0 / source.duration) - source.audio_rate).max(30000.0)
        });
    let density = source_rate / (source.width as f64 * source.height as f64 * rate);
    let cap = match source.mode.as_str() {
        "source" => Some(source.bytes as f64),
        "target" => Some(
            source
                .target_mb
                .filter(|n| n.is_finite() && *n > 0.0)
                .ok_or("Target size must be positive")?
                * 1e6,
        ),
        _ => None,
    };
    Ok(EncodingPlan {
        quality: if density < 0.045 {
            16
        } else if density < 0.1 {
            18
        } else {
            20
        },
        fps: rate,
        source_rate,
        cap,
        estimated_bytes: cap.map(|n| n * 0.96),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn settings(mode: &str) -> EncodingOptions {
        EncodingOptions {
            codec: "h264".into(),
            mode: mode.into(),
            auto_quality: true,
            recommended_quality: Some(90.0),
        }
    }
    #[test]
    fn lossless_never_uses_a_quality_estimate() {
        let args = encoder_options(&settings("lossless"), "libx264", 0, 0).unwrap();
        assert_eq!(&args[args.len() - 2..], ["-crf", "0"]);
        assert!(encoder_options(&settings("lossless"), "h264_nvenc", 0, 0).is_err());
    }
    #[test]
    fn auto_quality_is_bounded() {
        let args = encoder_options(&settings("quality"), "libx264", 0, 0).unwrap();
        assert_eq!(args.last().unwrap(), "22");
    }
    #[test]
    fn unknown_encoder_is_rejected() {
        assert!(encoder_options(&settings("quality"), "shell", 0, 0).is_err());
    }
    #[test]
    fn rejects_invalid_duration() {
        let info = SourceInfo {
            width: 1920,
            height: 1080,
            duration: 0.0,
            bytes: 100,
            audio_rate: 0.0,
            video_rate: None,
            frame_rate: "0/0".into(),
            mode: "quality".into(),
            target_mb: None,
        };
        assert!(plan(&info).is_err());
    }
}
