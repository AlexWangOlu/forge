#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generate a monochrome ICO for Forge: black rounded square + white diamond."""
import struct, math, os, sys

SIZES = [256, 128, 64, 48, 32, 16]
S = 1024  # supersampled canvas


def rounded_rect_sdf(x, y, cx, cy, half, r):
    dx = abs(x - cx) - (half - r)
    dy = abs(y - cy) - (half - r)
    dx = max(dx, 0.0)
    dy = max(dy, 0.0)
    return math.hypot(dx, dy) - r


def render():
    cx = cy = S / 2.0
    half = S * 0.5 - S * 0.03
    radius = S * 0.225
    diamond = S * 0.205          # half-diagonal
    stroke = S * 0.016           # inner white ring thickness
    px = bytearray(S * S * 4)
    for y in range(S):
        fy = y + 0.5
        row = y * S * 4
        for x in range(S):
            fx = x + 0.5
            i = row + x * 4
            d = rounded_rect_sdf(fx, fy, cx, cy, half, radius)
            a_out = min(max(0.5 - d, 0.0), 1.0)
            if a_out <= 0:
                continue
            # diamond distance (L1)
            dl = abs(fx - cx) + abs(fy - cy)
            a_dia = min(max(0.5 - (dl - diamond), 0.0), 1.0)
            # ring: between diamond and diamond+stroke
            a_ring = min(max(0.5 - (abs(dl - (diamond + stroke * 1.6)) - stroke * 0.7), 0.0), 1.0)
            v = 255.0 * max(a_dia, a_ring)
            # black base, white mark
            r = int(10 + (245 - 10) * (v / 255.0))
            g = int(10 + (245 - 10) * (v / 255.0))
            b = int(12 + (247 - 12) * (v / 255.0))
            px[i] = b
            px[i + 1] = g
            px[i + 2] = r
            px[i + 3] = int(255 * a_out)
    return px


def downsample(px, size):
    factor = S // size
    out = bytearray(size * size * 4)
    area = factor * factor
    for y in range(size):
        for x in range(size):
            r = g = b = a = 0
            for sy in range(factor):
                base = ((y * factor + sy) * S + x * factor) * 4
                for sx in range(factor):
                    i = base + sx * 4
                    a += px[i + 3]
                    r += px[i + 2] * px[i + 3]
                    g += px[i + 1] * px[i + 3]
                    b += px[i] * px[i + 3]
            o = (y * size + x) * 4
            if a:
                out[o] = min(255, b // a)
                out[o + 1] = min(255, g // a)
                out[o + 2] = min(255, r // a)
            out[o + 3] = a // area
    return out


def ico_image(px, size):
    """32-bit BMP DIB with an empty AND mask."""
    hdr = struct.pack('<IiiHHIIiiII', 40, size, size * 2, 1, 32, 0, 0, 0, 0, 0, 0)
    rows = []
    for y in range(size - 1, -1, -1):
        rows.append(bytes(px[y * size * 4:(y + 1) * size * 4]))
    xor = b''.join(rows)
    mask_row = ((size + 31) // 32) * 4
    mask = b'\x00' * (mask_row * size)
    return hdr + xor + mask


def main(out):
    base = render()
    images = [(s, ico_image(downsample(base, s), s)) for s in SIZES]
    offset = 6 + 16 * len(images)
    head = struct.pack('<HHH', 0, 1, len(images))
    dirs = b''
    for s, data in images:
        w = 0 if s >= 256 else s
        dirs += struct.pack('<BBBBHHII', w, w, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
    with open(out, 'wb') as f:
        f.write(head + dirs + b''.join(d for _, d in images))
    print('wrote', out, os.path.getsize(out), 'bytes')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'assets/icon.ico')
