//! Indofile Cloud member portal support.
//!
//! * `get_machine_hwid` — stable per-PC identifier shown on the login screen and
//!   sent to the licence server. It is a SHA-256 of the OS machine id, never the
//!   raw id, so the real motherboard/OS identifier does not leave the PC.
//! * `cmd_indofile_api` — POSTs a JSON body to the member Google Apps Script web
//!   app. It runs in Rust because the webview CSP (`connect-src 'self'`) blocks
//!   direct requests, and so the script URL can be pinned to Google hosts.

use sha2::{Digest, Sha256};
use std::time::Duration;

const HWID_PREFIX: &str = "IDF";

/// `IDF-XXXX-XXXX-XXXX-XXXX` from the first 16 hex characters of the digest.
fn format_hwid(digest_hex: &str) -> String {
    let hex: String = digest_hex
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .take(16)
        .collect::<String>()
        .to_uppercase();
    let groups: Vec<&str> = (0..hex.len()).step_by(4).map(|i| &hex[i..(i + 4).min(hex.len())]).collect();
    format!("{}-{}", HWID_PREFIX, groups.join("-"))
}

fn hwid_from_machine_id(machine_id: &str) -> String {
    let digest = Sha256::digest(format!("indofile-cloud|{}", machine_id.trim().to_lowercase()).as_bytes());
    let hex: String = digest.iter().map(|b| format!("{:02x}", b)).collect();
    format_hwid(&hex)
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn read_machine_id() -> Result<String, String> {
    machine_uid::get().map_err(|e| format!("[HWID_UNAVAILABLE] {}", e))
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn read_machine_id() -> Result<String, String> {
    Err("[HWID_UNAVAILABLE] Indofile Cloud member login is available on Windows only".into())
}

#[tauri::command]
pub fn get_machine_hwid() -> Result<String, String> {
    // An empty id would make every PC share one HWID, so treat it as a failure.
    let id = read_machine_id()?;
    if id.trim().is_empty() {
        return Err("[HWID_UNAVAILABLE] Empty machine id".into());
    }
    Ok(hwid_from_machine_id(&id))
}

fn allowed_api_url(url: &str) -> Result<reqwest::Url, String> {
    let parsed = reqwest::Url::parse(url).map_err(|_| "[API_URL] Invalid server URL".to_string())?;
    let host = parsed.host_str().unwrap_or_default();
    let google = host == "script.google.com" || host == "script.googleusercontent.com";
    if parsed.scheme() != "https" || !google {
        return Err("[API_URL] Server URL must be a Google Apps Script https address".into());
    }
    Ok(parsed)
}

#[tauri::command]
pub async fn cmd_indofile_api(url: String, body: String) -> Result<String, String> {
    let url = allowed_api_url(&url)?;
    if body.len() > 64 * 1024 {
        return Err("[API_BODY] Request too large".into());
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|_| "[API_CLIENT] Could not start network client".to_string())?;
    // text/plain keeps this a "simple" request; Apps Script cannot answer CORS preflight.
    let response = client
        .post(url)
        .header(reqwest::header::CONTENT_TYPE, "text/plain;charset=utf-8")
        .body(body)
        .send()
        .await
        .map_err(|_| "[API_NETWORK] Cannot reach the Indofile server. Check your internet connection.".to_string())?;
    if !response.status().is_success() {
        return Err(format!("[API_HTTP] Server returned status {}", response.status().as_u16()));
    }
    response
        .text()
        .await
        .map_err(|_| "[API_NETWORK] Server response was interrupted".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hwid_has_expected_shape() {
        let id = hwid_from_machine_id("ABCDEF-1234");
        assert!(id.starts_with("IDF-"));
        assert_eq!(id.len(), 23); // IDF- + 4 groups of 4 + 3 dashes
        assert!(id[4..].chars().all(|c| c == '-' || c.is_ascii_hexdigit()));
        assert_eq!(id, id.to_uppercase());
    }

    #[test]
    fn hwid_is_stable_and_case_insensitive() {
        assert_eq!(hwid_from_machine_id("Machine-ID"), hwid_from_machine_id(" machine-id "));
        assert_ne!(hwid_from_machine_id("a"), hwid_from_machine_id("b"));
    }

    #[test]
    fn api_url_is_pinned_to_google() {
        assert!(allowed_api_url("https://script.google.com/macros/s/AKfy/exec").is_ok());
        assert!(allowed_api_url("http://script.google.com/macros/s/x/exec").is_err());
        assert!(allowed_api_url("https://evil.example.com/exec").is_err());
        assert!(allowed_api_url("https://script.google.com.evil.com/exec").is_err());
    }
}
