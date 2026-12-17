'use strict';

const Sharp = require('sharp');

/*
 * Light copies (17.12.2026). `/<width>x<height>_light/<path>` serves an image
 * for places where weight matters more than the last bit of fidelity, the
 * newsletter emails first: an issue went out with 4.4 MB of original uploads.
 *
 * - The aspect ratio is kept (fit inside the box) and the image is never
 *   enlarged: a light copy is never heavier because the box was generous.
 * - Anything opaque goes out as JPEG with mozjpeg's encoder, which is what
 *   turns a 550 KB PNG screenshot of a photo into a fraction of that.
 * - Anything with transparency stays PNG, quantised to a palette, so logos
 *   keep their edges and their alpha.
 * - An animated GIF is only shrunk when it is wider or taller than the box;
 *   otherwise there is nothing to gain and the original is served (null).
 *
 * Existing URLs (`/<w>x<h>[_fit]/...`) are untouched: their copies are cached
 * forever, and changing what they return would mix old and new encodings.
 */
const JPEG_QUALITY = 78;
const PNG_QUALITY = 90;

async function lightImage(body, mime, width, height) {
    if (mime === 'image/gif') {
        const meta = await Sharp(body, { animated: true }).metadata();
        const frameHeight = meta.pageHeight || meta.height;
        const tooWide = width && meta.width > width;
        const tooTall = height && frameHeight > height;
        if (!tooWide && !tooTall) return null;
        const buffer = await Sharp(body, { animated: true, failOn: 'truncated', pages: -1 })
            .resize(width, height, { fit: 'inside', withoutEnlargement: true })
            .gif()
            .toBuffer();
        return { buffer, mime: 'image/gif' };
    }

    // Resized once to raw pixels; the alpha check and the encoder both read those.
    const { data, info } = await Sharp(body, { failOnError: false })
        .rotate()
        .resize(width, height, { fit: 'inside', withoutEnlargement: true })
        .raw()
        .toBuffer({ resolveWithObject: true });
    const pixels = () => Sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
    const { isOpaque } = await pixels().stats();

    if (isOpaque) {
        const buffer = await pixels().jpeg({ quality: JPEG_QUALITY, mozjpeg: true }).toBuffer();
        return { buffer, mime: 'image/jpeg' };
    }
    const buffer = await pixels().png({ palette: true, quality: PNG_QUALITY, effort: 8, compressionLevel: 9 }).toBuffer();
    return { buffer, mime: 'image/png' };
}

module.exports = { lightImage };
