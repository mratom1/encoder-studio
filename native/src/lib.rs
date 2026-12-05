//! Encoding policy and trusted media-process execution for Encoder Studio.
//!
//! The renderer never loads this crate. The desktop main process invokes the
//! versioned CLI boundary; FFmpeg remains a separate, independently licensed tool.

pub mod policy;
pub mod tools;
