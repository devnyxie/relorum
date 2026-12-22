// Package images turns uploads into what is stored: small PNGs for icons and
// avatars, JPEG photos for wishes and items (photo.go). PNG, JPEG and
// WebP in, pure Go throughout (no cgo), so output is identical everywhere.
package images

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

// MaxUploadBytes bounds the raw upload before decode: enough for an
// unedited phone photo, small enough that a hostile upload can't spend
// real CPU and memory on decoding.
const MaxUploadBytes = 8 << 20 // 8MB

// ErrUnsupported covers an undecodable file and a degenerate (zero-sized)
// image alike.
var ErrUnsupported = errors.New("unsupported or invalid image file")

// Fit scales the image to fit within limit x limit, keeping its aspect ratio
// and never upscaling, and returns it as PNG with its new size.
func Fit(r io.Reader, limit int) (pngBytes []byte, width, height int, err error) {
	src, err := decode(r)
	if err != nil {
		return nil, 0, 0, err
	}
	b := src.Bounds()
	scale := min(1, float64(limit)/float64(max(b.Dx(), b.Dy())))
	w, h := max(1, int(float64(b.Dx())*scale)), max(1, int(float64(b.Dy())*scale))
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, b, draw.Over, nil)
	out, err := encode(dst)
	return out, w, h, err
}

// Square crops the image's centered square and scales it to size x size.
func Square(r io.Reader, size int) ([]byte, error) {
	src, err := decode(r)
	if err != nil {
		return nil, err
	}
	b := src.Bounds()
	side := min(b.Dx(), b.Dy())
	x0, y0 := b.Min.X+(b.Dx()-side)/2, b.Min.Y+(b.Dy()-side)/2
	crop := image.Rect(x0, y0, x0+side, y0+side)
	out := min(size, side)
	dst := image.NewRGBA(image.Rect(0, 0, out, out))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, crop, draw.Over, nil)
	return encode(dst)
}

func decode(r io.Reader) (image.Image, error) {
	src, _, err := image.Decode(r)
	if err != nil || src.Bounds().Dx() <= 0 || src.Bounds().Dy() <= 0 {
		return nil, ErrUnsupported
	}
	return src, nil
}

func encode(img image.Image) ([]byte, error) {
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
