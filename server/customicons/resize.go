package customicons

import (
	"bytes"
	"errors"
	"image"
	_ "image/jpeg" // decode-only, registers itself with image.Decode
	"image/png"
	"io"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp" // decode-only
)

// MaxUploadBytes bounds the raw upload before decode - generous enough for
// an unedited phone photo, small enough to keep a bad-actor upload from
// spending real CPU/memory on decode+resize.
const MaxUploadBytes = 8 << 20 // 8MB

// maxOutputDim is the longer-side cap for a resized icon - contain, not
// cover: source aspect ratio is preserved (no center-crop), and a source
// already smaller than this is never upscaled (upscaling a tiny icon just
// produces a bigger, blurrier file for no benefit). ItemIcon renders the
// result with object-contain inside its own fixed square chip, using the
// real width/height stored alongside it.
const maxOutputDim = 256

// ErrUnsupportedImage covers both a genuinely undecodable file and a
// decoded image with a degenerate (zero) dimension.
var ErrUnsupportedImage = errors.New("unsupported or invalid image file")

// DecodeAndResize decodes r (PNG/JPEG/WebP - stdlib + golang.org/x/image,
// both pure Go, no cgo, so behavior is identical on local Mac dev and the
// Linux VM), resizes it to fit within maxOutputDim x maxOutputDim without
// upscaling, and re-encodes as PNG - a deterministic single output format
// regardless of input, rather than chasing WebP re-encoding (which needs
// cgo/libwebp and would break "identical on Mac and the VM").
func DecodeAndResize(r io.Reader) (pngBytes []byte, width, height int, err error) {
	src, _, err := image.Decode(r)
	if err != nil {
		return nil, 0, 0, ErrUnsupportedImage
	}
	b := src.Bounds()
	srcW, srcH := b.Dx(), b.Dy()
	if srcW <= 0 || srcH <= 0 {
		return nil, 0, 0, ErrUnsupportedImage
	}

	scale := float64(maxOutputDim) / float64(max(srcW, srcH))
	if scale > 1 {
		scale = 1 // never upscale
	}
	dstW := int(float64(srcW) * scale)
	dstH := int(float64(srcH) * scale)
	if dstW < 1 {
		dstW = 1
	}
	if dstH < 1 {
		dstH = 1
	}

	dst := image.NewRGBA(image.Rect(0, 0, dstW, dstH))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, b, draw.Over, nil)

	var buf bytes.Buffer
	if err := png.Encode(&buf, dst); err != nil {
		return nil, 0, 0, err
	}
	return buf.Bytes(), dstW, dstH, nil
}
