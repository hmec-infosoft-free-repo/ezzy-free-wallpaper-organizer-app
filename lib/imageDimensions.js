const fs = require('fs');

/**
 * Reads image dimensions (width, height) from file headers in pure JS.
 * Supports PNG, JPEG, GIF, BMP, and WebP (VP8, VP8L, VP8X).
 */
function getImageDimensions(filePath) {
    try {
        const fd = fs.openSync(filePath, 'r');
        const stat = fs.fstatSync(fd);
        const readSize = Math.min(stat.size, 65536);
        const buf = Buffer.alloc(readSize);
        fs.readSync(fd, buf, 0, readSize, 0);
        fs.closeSync(fd);

        if (buf.length < 10) return null;

        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
            if (buf.length >= 24) {
                return {
                    width: buf.readUInt32BE(16),
                    height: buf.readUInt32BE(20)
                };
            }
        }

        // GIF: GIF87a or GIF89a
        if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
            return {
                width: buf.readUInt16LE(6),
                height: buf.readUInt16LE(8)
            };
        }

        // BMP: BM
        if (buf[0] === 0x42 && buf[1] === 0x4D && buf.length >= 26) {
            return {
                width: Math.abs(buf.readInt32LE(18)),
                height: Math.abs(buf.readInt32LE(22))
            };
        }

        // WebP: RIFF....WEBP
        if (
            buf.toString('ascii', 0, 4) === 'RIFF' &&
            buf.toString('ascii', 8, 12) === 'WEBP' &&
            buf.length >= 30
        ) {
            const chunkHeader = buf.toString('ascii', 12, 16);
            if (chunkHeader === 'VP8 ' && buf.length >= 30) {
                return {
                    width: buf.readUInt16LE(26) & 0x3fff,
                    height: buf.readUInt16LE(28) & 0x3fff
                };
            }
            if (chunkHeader === 'VP8L' && buf.length >= 25) {
                const bits = buf.readUInt32LE(21);
                return {
                    width: (bits & 0x3fff) + 1,
                    height: ((bits >> 14) & 0x3fff) + 1
                };
            }
            if (chunkHeader === 'VP8X' && buf.length >= 30) {
                return {
                    width: (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1,
                    height: (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1
                };
            }
        }

        // JPEG: FF D8
        if (buf[0] === 0xFF && buf[1] === 0xD8) {
            let offset = 2;
            while (offset + 4 < buf.length) {
                if (buf[offset] !== 0xFF) {
                    offset++;
                    continue;
                }
                const marker = buf[offset + 1];
                // Skip padding FF bytes
                if (marker === 0xFF) {
                    offset++;
                    continue;
                }
                // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
                const isSOF =
                    (marker >= 0xC0 && marker <= 0xC3) ||
                    (marker >= 0xC5 && marker <= 0xC7) ||
                    (marker >= 0xC9 && marker <= 0xCB) ||
                    (marker >= 0xCD && marker <= 0xCF);

                if (isSOF && offset + 9 < buf.length) {
                    return {
                        height: buf.readUInt16BE(offset + 5),
                        width: buf.readUInt16BE(offset + 7)
                    };
                }
                if (offset + 3 >= buf.length) break;
                const blockLength = buf.readUInt16BE(offset + 2);
                if (blockLength < 2) break;
                offset += 2 + blockLength;
            }
        }
    } catch (_) {
        return null;
    }
    return null;
}

function classifyAspectRatio(width, height) {
    if (!width || !height) return 'Unknown';
    const ratio = width / height;
    if (ratio >= 2.1) return 'Ultrawide';
    if (ratio >= 1.25) return 'Landscape';
    if (ratio <= 0.85) return 'Portrait';
    return 'Square';
}

module.exports = { getImageDimensions, classifyAspectRatio };
