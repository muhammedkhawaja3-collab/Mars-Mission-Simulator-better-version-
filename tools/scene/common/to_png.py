"""Stores packed geometry as a lossless picture: half the size, and every web host serves it.

Usage: to_png.py OUTDIR kit parts site rocks crew   (reads kit.bin …, writes OUTDIR/kit_mesh.png …)
"""

import os
import struct
import sys
import zlib

WIDTH = 1024  # pixels; three bytes each


def png(data):
    row = WIDTH * 3
    height = -(-len(data) // row)
    data = data.ljust(row * height, b"\0")
    raw = b"".join(b"\0" + data[i * row : (i + 1) * row] for i in range(height))

    def chunk(kind, body):
        check = zlib.crc32(kind + body)
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", check)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", WIDTH, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


if __name__ == "__main__":
    for name in sys.argv[2:]:
        with open(f"{name}.bin", "rb") as f:
            packed = f.read()
        picture = png(packed)
        with open(os.path.join(sys.argv[1], f"{name}_mesh.png"), "wb") as f:
            f.write(picture)
        print(name, len(packed) // 1024, "KB ->", len(picture) // 1024, "KB")
