//! Indofile Cloud portal helpers: permanent hardware ID and the HTTPS bridge
//! to the Google Apps Script backend.
//!
//! The webview talks to Apps Script through `portal_request` instead of
//! `fetch`: Apps Script answers POSTs with a cross-origin redirect that a
//! webview blocks under CORS, and the app CSP does not allow script.google.com.

use sha2::{Digest, Sha256};
use std::time::Duration;

const HWID_SALT: &str = "indofile-cloud:v1:";
const ALLOWED_HOSTS: [&str; 2] = ["script.google.com", "script.googleusercontent.com"];
const MAX_RESPONSE_BYTES: usize = 8 * 1024 * 1024;

/// Format a raw machine identifier as `IDF-XXXX-XXXX-XXXX-XXXX`.
///
/// The raw OS identifier is hashed first so the real machine GUID never leaves
/// the computer; the result is stable for the same PC.
fn format_hwid(raw: &str) -> String {
    let digest = Sha256::digest(format!("{HWID_SALT}{}", raw.trim().to_lowercase()).as_bytes());
    let hex: String = digest.iter().take(8).map(|b| format!("{b:02X}")).collect();
    format!(
        "IDF-{}-{}-{}-{}",
        &hex[0..4],
        &hex[4..8],
        &hex[8..12],
        &hex[12..16]
    )
}

#[tauri::command]
pub fn get_machine_hwid() -> Result<String, String> {
    let raw = machine_uid::get().map_err(|error| format!("HWID_UNAVAILABLE: {error}"))?;
    if raw.trim().is_empty() {
        return Err("HWID_UNAVAILABLE: empty machine id".to_string());
    }
    Ok(format_hwid(&raw))
}

fn validate_portal_url(url: &str) -> Result<reqwest::Url, String> {
    let parsed = reqwest::Url::parse(url.trim()).map_err(|_| "PORTAL_URL_INVALID".to_string())?;
    let host_ok = parsed
        .host_str()
        .map(|host| ALLOWED_HOSTS.contains(&host))
        .unwrap_or(false);
    if parsed.scheme() != "https" || !host_ok {
        return Err("PORTAL_URL_NOT_ALLOWED".to_string());
    }
    Ok(parsed)
}

/// POST a JSON payload to the Apps Script Web App and return its JSON reply.
#[tauri::command]
pub async fn portal_request(
    url: String,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let url = validate_portal_url(&url)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .post(url)
        // text/plain avoids any preflight and Apps Script reads the raw body.
        .header(reqwest::header::CONTENT_TYPE, "text/plain;charset=utf-8")
        .body(payload.to_string())
        .send()
        .await
        .map_err(|error| format!("PORTAL_NETWORK: {error}"))?;
    let status = response.status();
    let bytes = response
        .bytes()
        .await
        .map_err(|error| format!("PORTAL_NETWORK: {error}"))?;
    if bytes.len() > MAX_RESPONSE_BYTES {
        return Err("PORTAL_RESPONSE_TOO_LARGE".to_string());
    }
    if !status.is_success() {
        return Err(format!("PORTAL_HTTP_{}", status.as_u16()));
    }
    serde_json::from_slice(&bytes).map_err(|_| "PORTAL_BAD_RESPONSE".to_string())
}

/// Size in bytes of a local file picked for upload (used to fill the catalog size).
#[tauri::command]
pub async fn portal_file_size(path: String) -> Result<u64, String> {
    let metadata = tokio::fs::metadata(&path)
        .await
        .map_err(|error| format!("FILE_UNREADABLE: {error}"))?;
    if !metadata.is_file() {
        return Err("FILE_UNREADABLE: not a regular file".to_string());
    }
    Ok(metadata.len())
}
