//! Indofile Cloud: HWID perangkat, jalur ke server Apps Script, dan info file.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::time::Duration;

/// URL Web App Apps Script (berakhiran `/exec`).
/// Isi di sini, atau set variabel `INDOFILE_API_URL` saat build (GitHub Actions).
const DEFAULT_API_URL: &str = "GANTI_DENGAN_URL_WEB_APP_ANDA";

fn api_url() -> Result<&'static str, String> {
    let url = match option_env!("INDOFILE_API_URL") {
        Some(value) if !value.trim().is_empty() => value.trim(),
        _ => DEFAULT_API_URL,
    };
    if url.starts_with("https://script.google.com/") {
        Ok(url)
    } else {
        Err("URL server Indofile belum diatur pada aplikasi ini.".into())
    }
}

/// ID mesin Windows (MachineGuid) yang di-hash menjadi `IDF-XXXX-XXXX-XXXX-XXXX`.
/// Berubah bila Windows diinstal ulang: Admin perlu Reset HWID.
#[tauri::command]
pub fn get_machine_hwid() -> Result<String, String> {
    let raw = machine_uid::get().map_err(|e| format!("HWID tidak terbaca: {e}"))?;
    let digest = Sha256::digest(format!("indofile-cloud:{}", raw.trim()).as_bytes());
    let hex: String = digest.iter().take(8).map(|b| format!("{b:02X}")).collect();
    Ok(format!(
        "IDF-{}-{}-{}-{}",
        &hex[0..4],
        &hex[4..8],
        &hex[8..12],
        &hex[12..16]
    ))
}

/// Permintaan ke Apps Script lewat Rust (tidak terhalang CSP/CORS WebView).
#[tauri::command]
pub async fn indofile_api(body: serde_json::Value) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;
    // Apps Script menjawab POST dengan redirect; reqwest mengikutinya sebagai GET.
    let response = client
        .post(api_url()?)
        .header("Content-Type", "text/plain;charset=utf-8")
        .body(body.to_string())
        .send()
        .await
        .map_err(|_| "Tidak bisa terhubung ke server. Periksa internet Anda.".to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|_| {
        format!("Jawaban server tidak valid (HTTP {status}). Pastikan akses Web App: Anyone.")
    })
}

#[derive(Serialize)]
pub struct PickedFile {
    name: String,
    size: u64,
}

#[tauri::command]
pub fn indofile_file_info(path: String) -> Result<PickedFile, String> {
    let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("Pilih sebuah file, bukan folder.".into());
    }
    let name = std::path::Path::new(&path)
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("Nama file tidak valid")?
        .to_string();
    Ok(PickedFile {
        name,
        size: meta.len(),
    })
}
