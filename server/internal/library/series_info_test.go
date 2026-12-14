package library

import (
	"strings"
	"testing"

	"github.com/tabunugoku/mars/server/internal/scan"
)

func TestProjectSeriesInfo(t *testing.T) {
	if got := projectSeriesInfo(nil); got != nil {
		t.Fatalf("expected nil for nil input, got %+v", got)
	}

	// Book-only fields (like a huge Summary) must not allocate a retained series entry.
	bookOnly := &scan.ComicInfo{
		Title:   "Chapter 1",
		Number:  "1",
		Summary: strings.Repeat("x", 16*1024),
	}
	if got := projectSeriesInfo(bookOnly); got != nil {
		t.Fatalf("expected nil for book-only ComicInfo, got %+v", got)
	}

	full := &scan.ComicInfo{
		Series:      "Kotonoha Library",
		Publisher:   "Lantern Press",
		Genre:       "Mystery, Slice of Life",
		LanguageISO: "ja",
		Manga:       "YesAndRightToLeft",
		Count:       14,
		Writer:      "Alice",
		Summary:     strings.Repeat("y", 16*1024),
	}
	got := projectSeriesInfo(full)
	if got == nil {
		t.Fatal("expected non-nil seriesComicInfo")
	}
	if got.series != "Kotonoha Library" || got.publisher != "Lantern Press" || got.languageISO != "ja" ||
		got.direction != "rtl" || got.count != 14 || len(got.genres) != 2 || len(got.authors) != 1 {
		t.Fatalf("unexpected projection: %+v", got)
	}
}
