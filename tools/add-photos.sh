#!/bin/zsh
# Usage: tools/add-photos.sh <album-id> photo1 [photo2 ...]
# Writes images/photos/<album-id>/*.jpg, at most 1600px wide or tall, upright and
# without metadata, plus a small copy for the grid. Prints the HTML to paste.
set -e
album=$1; shift
[[ $album =~ '^[a-z0-9-]+$' && $# -gt 0 ]] || { echo "usage: $0 <album-id> photo..." >&2; exit 1; }
out="${0:A:h}/../images/photos/$album"
mkdir -p "$out"
osascript -l JavaScript - "$album" "${out:A}" "${@:A}" <<'JXA'
ObjC.import('Foundation'); ObjC.import('ImageIO'); ObjC.import('CoreGraphics');
function run([album, out, ...files]) {
    const url = path => $.CFURLCreateWithFileSystemPath(null, $(path), $.kCFURLPOSIXPathStyle, false);
    const exists = path => $.NSFileManager.defaultManager.fileExistsAtPath(path);
    // Redrawn from pixels, so nothing from the original file's metadata survives
    const save = (source, path, size, quality) => {
        const image = $.CGImageSourceCreateThumbnailAtIndex(source, 0, $({
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: size
        }));
        const file = $.CGImageDestinationCreateWithURL(url(path), $('public.jpeg'), 1, null);
        $.CGImageDestinationAddImage(file, image, $({ kCGImageDestinationLossyCompressionQuality: quality }));
        if (!$.CGImageDestinationFinalize(file)) throw new Error(`could not write ${path}`);
        return [$.CGImageGetWidth(image), $.CGImageGetHeight(image)];
    };
    let n = 0;
    return files.map(file => {
        if (!exists(file)) throw new Error(`no such file: ${file}`);
        do n++; while (exists(`${out}/${n}.jpg`));
        const source = $.CGImageSourceCreateWithURL(url(file), null);
        save(source, `${out}/${n}.jpg`, 1600, 0.82);
        const [w, h] = save(source, `${out}/${n}-small.jpg`, 800, 0.78);
        const base = `images/photos/${album}/${n}`;
        return `                            <a class="photo" href="${base}.jpg"><img src="${base}-small.jpg" width="${w}" height="${h}" loading="lazy" alt="DESCRIBE THIS PHOTO"></a>`;
    }).join('\n');
}
JXA
