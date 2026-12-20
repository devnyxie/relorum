package images

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"testing"
)

func pngOf(t *testing.T, w, h int, at func(x, y int) color.Color) *bytes.Reader {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			img.Set(x, y, at(x, y))
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return bytes.NewReader(buf.Bytes())
}

func TestProcessPhotoProductOnWhite(t *testing.T) {
	red := color.RGBA{200, 30, 30, 255}
	p, err := ProcessPhoto(pngOf(t, 400, 300, func(x, y int) color.Color {
		if x > 120 && x < 280 && y > 80 && y < 220 {
			return red
		}
		return color.White
	}))
	if err != nil {
		t.Fatal(err)
	}
	if !p.Plain {
		t.Error("a product on white should be plain")
	}
	if p.Width != 400 || p.Height != 300 {
		t.Errorf("size %dx%d, want 400x300 (never upscaled)", p.Width, p.Height)
	}
	if p.Tint[1:3] <= p.Tint[3:5] {
		t.Errorf("tint %s should lean red", p.Tint)
	}
}

func TestProcessPhotoScene(t *testing.T) {
	p, err := ProcessPhoto(pngOf(t, 3200, 2000, func(x, y int) color.Color {
		return color.RGBA{uint8(x % 256), uint8(y % 256), 90, 255}
	}))
	if err != nil {
		t.Fatal(err)
	}
	if p.Plain {
		t.Error("a busy picture isn't plain")
	}
	if p.Width != 1600 || p.Height != 1000 {
		t.Errorf("size %dx%d, want 1600x1000", p.Width, p.Height)
	}
}

func TestProcessPhotoTransparentCutout(t *testing.T) {
	p, err := ProcessPhoto(pngOf(t, 200, 200, func(x, y int) color.Color {
		if x > 60 && x < 140 && y > 60 && y < 140 {
			return color.RGBA{20, 20, 160, 255}
		}
		return color.Transparent
	}))
	if err != nil {
		t.Fatal(err)
	}
	if !p.Plain {
		t.Error("a cut-out lands on white and reads as plain")
	}
}
