package images

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"math"

	"golang.org/x/image/draw"
)

// Photo is a picture kept at two sizes, with what the page needs to frame
// it before either loads.
type Photo struct {
	Full, Small   []byte // JPEG
	Width, Height int    // of Full
	// Tint is the picture's overall colour, as #rrggbb.
	Tint string
	// Plain is a product shot on a light, even background: shown mounted
	// on a tinted card rather than cropped.
	Plain bool
}

const (
	fullSide  = 1600
	smallSide = 640
)

// ProcessPhoto decodes an upload, flattens any transparency onto white
// (a cut-out product then reads as a plain shot), and measures it.
func ProcessPhoto(r io.Reader) (Photo, error) {
	src, err := decode(r)
	if err != nil {
		return Photo{}, err
	}
	b := src.Bounds()
	flat := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	draw.Draw(flat, flat.Bounds(), image.White, image.Point{}, draw.Src)
	draw.Draw(flat, flat.Bounds(), src, b.Min, draw.Over)

	full := scaleWithin(flat, fullSide)
	small := scaleWithin(full, smallSide)
	p := Photo{Width: full.Bounds().Dx(), Height: full.Bounds().Dy()}
	if p.Full, err = encodeJPEG(full, 85); err != nil {
		return Photo{}, err
	}
	if p.Small, err = encodeJPEG(small, 82); err != nil {
		return Photo{}, err
	}
	probe := scaleWithin(small, 48)
	p.Tint = tint(probe)
	p.Plain = plainBackground(probe)
	return p, nil
}

func scaleWithin(src image.Image, limit int) *image.RGBA {
	b := src.Bounds()
	scale := min(1, float64(limit)/float64(max(b.Dx(), b.Dy())))
	w, h := max(1, int(float64(b.Dx())*scale)), max(1, int(float64(b.Dy())*scale))
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, b, draw.Src, nil)
	return dst
}

func encodeJPEG(img image.Image, quality int) ([]byte, error) {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: quality}); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func rgb(c color.Color) (r, g, b float64) {
	cr, cg, cb, _ := c.RGBA()
	return float64(cr >> 8), float64(cg >> 8), float64(cb >> 8)
}

// tint averages the picture, leaning on its colourful pixels so a red shoe
// on grey reads red, not grey.
func tint(img *image.RGBA) string {
	var sr, sg, sb, sw float64
	b := img.Bounds()
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			r, g, bl := rgb(img.At(x, y))
			hi, lo := math.Max(r, math.Max(g, bl)), math.Min(r, math.Min(g, bl))
			w := 0.15 + (hi-lo)/255
			sr, sg, sb, sw = sr+r*w, sg+g*w, sb+bl*w, sw+w
		}
	}
	return fmt.Sprintf("#%02x%02x%02x", int(sr/sw), int(sg/sw), int(sb/sw))
}

// plainBackground: the outermost ring of pixels is light and nearly even.
func plainBackground(img *image.RGBA) bool {
	b := img.Bounds()
	var lum []float64
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			if x == b.Min.X || y == b.Min.Y || x == b.Max.X-1 || y == b.Max.Y-1 {
				r, g, bl := rgb(img.At(x, y))
				lum = append(lum, 0.2126*r+0.7152*g+0.0722*bl)
			}
		}
	}
	var mean float64
	for _, l := range lum {
		mean += l
	}
	mean /= float64(len(lum))
	var spread float64
	for _, l := range lum {
		spread += (l - mean) * (l - mean)
	}
	return mean > 215 && math.Sqrt(spread/float64(len(lum))) < 10
}
