// Creates a simple app icon as an SVG, then converts to .icns via macOS sips/iconutil
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SVG = `<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#0c8ee7;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#01599f;stop-opacity:1" />
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" rx="220" fill="url(#bg)"/>
  <text x="512" y="620" font-family="SF Pro Display, Helvetica, Arial, sans-serif" font-weight="700" font-size="520" fill="white" text-anchor="middle">$</text>
  <path d="M280 750 Q512 680 744 750" stroke="rgba(255,255,255,0.3)" stroke-width="8" fill="none"/>
  <path d="M280 790 Q512 720 744 790" stroke="rgba(255,255,255,0.15)" stroke-width="6" fill="none"/>
</svg>`;

const buildDir = path.join(__dirname, '..', 'build');
if (!fs.existsSync(buildDir)) fs.mkdirSync(buildDir);

const svgPath = path.join(buildDir, 'icon.svg');
fs.writeFileSync(svgPath, SVG);

// Create iconset directory
const iconsetDir = path.join(buildDir, 'icon.iconset');
if (fs.existsSync(iconsetDir)) fs.rmSync(iconsetDir, { recursive: true });
fs.mkdirSync(iconsetDir);

// Use sips to convert SVG -> PNG at various sizes
// First create a large PNG from the SVG using a temp HTML approach
// Actually, sips can't read SVG. Let's use the built-in macOS `qlmanage` or just create PNGs with sips from a base PNG.

// Simpler approach: write a tiny HTML file and use `/usr/bin/python3` with Pillow or just use `rsvg-convert`
// Most reliable on macOS: use AppKit via python

const pythonScript = `
import subprocess, os, sys

svg_path = sys.argv[1]
iconset_path = sys.argv[2]

# Use webkit to render SVG to PNG
import Cocoa
import WebKit
import Foundation
import objc

# Simpler: just create colored PNGs with Core Graphics
from Quartz import *

def create_icon(size, path):
    cs = CGColorSpaceCreateDeviceRGB()
    ctx = CGBitmapContextCreate(None, size, size, 8, 0, cs, kCGImageAlphaPremultipliedLast)

    # Background rounded rect
    r = size * 0.215
    rect = CGRectMake(0, 0, size, size)
    path_ref = CGPathCreateWithRoundedRect(rect, r, r, None)

    # Gradient
    colors = [
        CGColorCreate(cs, [12/255, 142/255, 231/255, 1.0]),
        CGColorCreate(cs, [1/255, 89/255, 159/255, 1.0]),
    ]
    gradient = CGGradientCreateWithColors(cs, colors, [0.0, 1.0])

    CGContextSaveGState(ctx)
    CGContextAddPath(ctx, path_ref)
    CGContextClip(ctx)
    CGContextDrawLinearGradient(ctx, gradient, CGPointMake(0, size), CGPointMake(size, 0), 0)
    CGContextRestoreGState(ctx)

    # Dollar sign
    CGContextSetRGBFillColor(ctx, 1, 1, 1, 1)
    font_size = size * 0.5
    attrs = {
        Cocoa.NSFontAttributeName: Cocoa.NSFont.fontWithName_size_("SF Pro Display Bold", font_size) or Cocoa.NSFont.boldSystemFontOfSize_(font_size),
        Cocoa.NSForegroundColorAttributeName: Cocoa.NSColor.whiteColor(),
    }
    string = Cocoa.NSAttributedString.alloc().initWithString_attributes_("$", attrs)
    str_size = string.size()
    x = (size - str_size.width) / 2
    y = (size - str_size.height) / 2 - size * 0.02

    # Need to draw in flipped context via NSGraphicsContext
    img = Cocoa.NSImage.alloc().initWithSize_(Cocoa.NSMakeSize(size, size))
    img.lockFocus()
    ns_ctx = Cocoa.NSGraphicsContext.currentContext()

    # Draw gradient background
    bezier = Cocoa.NSBezierPath.bezierPathWithRoundedRect_xRadius_yRadius_(
        Cocoa.NSMakeRect(0, 0, size, size), r, r
    )
    gradient_ns = Cocoa.NSGradient.alloc().initWithStartingColor_endingColor_(
        Cocoa.NSColor.colorWithRed_green_blue_alpha_(12/255, 142/255, 231/255, 1),
        Cocoa.NSColor.colorWithRed_green_blue_alpha_(1/255, 89/255, 159/255, 1),
    )
    gradient_ns.drawInBezierPath_angle_(bezier, -45)

    # Draw text
    string.drawAtPoint_(Cocoa.NSMakePoint(x, y))

    img.unlockFocus()

    # Save as PNG
    tiff = img.TIFFRepresentation()
    bitmap = Cocoa.NSBitmapImageRep.imageRepWithData_(tiff)
    png_data = bitmap.representationUsingType_properties_(Cocoa.NSBitmapImageFileTypePNG, {})
    png_data.writeToFile_atomically_(path, True)

sizes = [16, 32, 64, 128, 256, 512, 1024]
for s in sizes:
    create_icon(s, os.path.join(iconset_path, f"icon_{s}x{s}.png"))
    if s <= 512:
        create_icon(s * 2, os.path.join(iconset_path, f"icon_{s}x{s}@2x.png"))

print("Icons created successfully")
`;

const pyPath = path.join(buildDir, 'create_icons.py');
fs.writeFileSync(pyPath, pythonScript);

try {
  execSync(`/usr/bin/python3 "${pyPath}" "${svgPath}" "${iconsetDir}"`, { stdio: 'inherit' });
  execSync(`iconutil -c icns "${iconsetDir}" -o "${path.join(buildDir, 'icon.icns')}"`, { stdio: 'inherit' });
  console.log('Created build/icon.icns');
} catch (e) {
  console.log('Icon generation via python failed, creating fallback PNG icon...');
  // Fallback: just create a simple 512x512 PNG using sips from a solid color
  // We'll let electron-builder use the default icon
  console.log('Will use default Electron icon. You can replace build/icon.icns manually.');
}
