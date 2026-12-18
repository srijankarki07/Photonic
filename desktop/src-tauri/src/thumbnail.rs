//! Local previews only. Originals never enter the webview for a file list.
use gdk_pixbuf::{Pixbuf, glib};
use std::path::Path;
use tauri::Manager;

const SIDE: i32 = 384;
const MAX_BYTES: u64 = 64 * 1024 * 1024;
const MAX_PIXELS: i64 = 64_000_000;

fn preview(path: &Path, allowed: impl FnOnce(&Path) -> bool) -> Option<Vec<u8>> {
    let path = path.canonicalize().ok()?;
    if !allowed(&path) {
        return None;
    }
    let metadata = path.metadata().ok()?;
    if !metadata.is_file() || metadata.len() > MAX_BYTES {
        return None;
    }

    // Avoid handing videos, RAW files or unknown formats to image loaders.
    let (format, width, height) = Pixbuf::file_info(&path)?;
    if !matches!(
        format.name()?.as_str(),
        "jpeg" | "png" | "webp" | "gif" | "bmp"
    ) || width <= 0
        || height <= 0
        || i64::from(width) * i64::from(height) > MAX_PIXELS
    {
        return None;
    }
    let side = SIDE.min(width.max(height));
    let scaled = Pixbuf::from_file_at_scale(&path, side, side, true).ok()?;
    scaled
        .apply_embedded_orientation()?
        .save_to_bufferv("jpeg", &[("quality", "83")])
        .ok()
}

#[tauri::command]
pub async fn media_thumbnail(app: tauri::AppHandle, path: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let scope = app.asset_protocol_scope();
        let bytes = preview(Path::new(&path), |file| scope.is_allowed(file))?;
        Some(format!(
            "data:image/jpeg;base64,{}",
            glib::base64_encode(&bytes)
        ))
    })
    .await
    .ok()
    .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;
    use gdk_pixbuf::Colorspace;
    use std::io::{Cursor, Write};

    #[test]
    fn preview_requires_scope_and_scales_large_images_without_writing_them() {
        let path =
            std::env::temp_dir().join(format!("photonic-preview-{}.jpg", std::process::id()));
        let image = Pixbuf::new(Colorspace::Rgb, false, 8, 4000, 3000).unwrap();
        image.fill(0x228844ff);
        let original = image.save_to_bufferv("jpeg", &[]).unwrap();
        let mut file = std::fs::File::create_new(&path).unwrap();
        file.write_all(&original).unwrap();
        assert!(preview(&path, |_| false).is_none());
        let output = preview(&path, |_| true).unwrap();
        let thumb = Pixbuf::from_read(Cursor::new(output)).unwrap();
        assert_eq!((thumb.width(), thumb.height()), (SIDE, SIDE * 3 / 4));
        assert_eq!(std::fs::read(&path).unwrap(), original);
        file.set_len(0).unwrap();
        assert!(preview(&path, |_| true).is_none());
        std::fs::remove_file(path).unwrap();
    }
}
