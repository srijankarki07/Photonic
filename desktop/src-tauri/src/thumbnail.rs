//! Local previews only. Originals never enter the webview for a file list.
use gdk_pixbuf::{Pixbuf, glib};
use std::path::Path;
use std::process::{Command, Stdio};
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
    if !metadata.is_file() || metadata.len() == 0 {
        return None;
    }
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "mp4" | "mov" | "m4v" | "mkv" | "avi" | "wmv" | "mpg" | "mpeg" | "3gp" | "3g2" | "mts"
        | "m2ts" | "ts" | "webm" | "vob" | "flv" => frame(&path),
        "jpg" | "jpeg" | "png" | "webp" | "gif" | "bmp" | "heic" | "heif" | "avif" | "tif"
        | "tiff" | "jxl"
            if metadata.len() <= MAX_BYTES =>
        {
            photo(&path)
        }
        _ => None,
    }
}

// The system FFmpeg can also read the first frame of local videos and images
// with no installed GTK loader. Limit probing, codec threads and wall time.
// Exclude network protocols, playlists, image sequences and external tracks.
fn frame(path: &Path) -> Option<Vec<u8>> {
    const FORMATS: &str = concat!(
        "mov,matroska,avi,asf,mpeg,mpegts,flv,webp_pipe,jpeg_pipe,",
        "png_pipe,bmp_pipe,tiff_pipe,gif,jpegxl_pipe,heif"
    );
    let output = Command::new("/usr/bin/timeout")
        .env_clear()
        .args([
            "-s",
            "KILL",
            "6s",
            "/usr/bin/ffmpeg",
            "-nostdin",
            "-v",
            "error",
        ])
        .args(["-protocol_whitelist", "file", "-format_whitelist", FORMATS])
        .args(["-threads", "1", "-max_pixels", &MAX_PIXELS.to_string()])
        .args(["-probesize", "4194304", "-analyzeduration", "3000000"])
        .arg("-i")
        .arg(path)
        .args(["-map", "0:v:0", "-frames:v", "1", "-filter_threads", "1"])
        .args([
            "-vf",
            &format!("scale={SIDE}:{SIDE}:force_original_aspect_ratio=decrease"),
        ])
        .args(["-threads", "1", "-f", "mjpeg", "pipe:1"])
        .stderr(Stdio::null())
        .output()
        .ok()?;
    (output.status.success() && output.stdout.starts_with(&[0xff, 0xd8])).then_some(output.stdout)
}

fn photo(path: &Path) -> Option<Vec<u8>> {
    let Some((format, width, height)) = Pixbuf::file_info(path) else {
        return frame(path);
    };
    if width <= 0 || height <= 0 || i64::from(width) * i64::from(height) > MAX_PIXELS {
        return None;
    }
    if !matches!(
        format.name()?.as_str(),
        "jpeg"
            | "png"
            | "webp"
            | "gif"
            | "bmp"
            | "heic"
            | "heif"
            | "avif"
            | "heif/avif"
            | "tiff"
            | "jxl"
    ) {
        return frame(path);
    }
    let side = SIDE.min(width.max(height));
    let Ok(scaled) = Pixbuf::from_file_at_scale(path, side, side, true) else {
        return frame(path);
    };
    scaled
        .apply_embedded_orientation()?
        .save_to_bufferv("jpeg", &[("quality", "83")])
        .ok()
        .or_else(|| frame(path))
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
    #[ignore = "requires PHOTONIC_TEST_MEDIA with local test images and a video"]
    fn common_formats_produce_bounded_jpegs() {
        let dir = std::env::var("PHOTONIC_TEST_MEDIA").unwrap();
        for extension in [
            "heic", "heif", "avif", "webp", "jxl", "tiff", "jpg", "png", "gif", "bmp", "mp4",
        ] {
            let path = Path::new(&dir).join(format!("test.{extension}"));
            let data = preview(&path, |_| true).unwrap_or_else(|| panic!("{extension}"));
            assert!(data.starts_with(&[0xff, 0xd8]));
            let image = Pixbuf::from_read(Cursor::new(data)).unwrap();
            assert!(image.width().max(image.height()) <= SIDE);
        }
    }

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
