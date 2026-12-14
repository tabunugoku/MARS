package httpapi

import (
	"image/color"
	"net/http"
	"path/filepath"
	"slices"
	"testing"
)

func TestLibraryOneshotOptionsAPI(t *testing.T) {
	e := newEnv(t)
	root := t.TempDir()
	img := pngBytes(t, 20, 30, color.RGBA{20, 20, 20, 255})
	writeCBZ(t, filepath.Join(root, "r1.cbz"), map[string][]byte{"1.png": img})
	writeCBZ(t, filepath.Join(root, "r2.cbz"), map[string][]byte{"1.png": img})
	writeCBZ(t, filepath.Join(root, "_oneshots", "o1.cbz"), map[string][]byte{"1.png": img})
	writeCBZ(t, filepath.Join(root, "_oneshots", "nested", "o2.cbz"), map[string][]byte{"1.png": img})

	// Invalid oneshotDirs rejected with 400.
	e.admin.json(http.MethodPost, "/api/v1/libraries", map[string]any{
		"name": "Bad", "root": root, "kind": "manga", "oneshotDirs": []string{"../escape"},
	}, http.StatusBadRequest, nil)

	// Create library with default rootOneshots=false and oneshotDirs=["_oneshots/"].
	var lib Library
	e.admin.json(http.MethodPost, "/api/v1/libraries", map[string]any{
		"name": "RootLib", "root": root, "kind": "manga", "oneshotDirs": []string{" _oneshots/ "},
	}, http.StatusCreated, &lib)
	if lib.RootOneshots {
		t.Fatal("expected default rootOneshots=false")
	}
	if !slices.Equal(lib.OneshotDirs, []string{"_oneshots"}) {
		t.Fatalf("expected normalized oneshotDirs=[_oneshots], got %v", lib.OneshotDirs)
	}
	e.waitTasks()

	// Root files r1+r2 grouped into 1 series ("RootLib"), plus o1 and o2 = 3 series total.
	var series []Series
	e.admin.json(http.MethodGet, "/api/v1/series?libraryId="+lib.Id, nil, http.StatusOK, &series)
	if len(series) != 3 {
		t.Fatalf("expected 3 series, got %d: %+v", len(series), series)
	}

	// Update via PATCH: enable rootOneshots, reject invalid oneshotDirs.
	e.admin.json(http.MethodPatch, "/api/v1/libraries/"+lib.Id, map[string]any{
		"oneshotDirs": []string{"/abs/path"},
	}, http.StatusBadRequest, nil)

	var updated Library
	e.admin.json(http.MethodPatch, "/api/v1/libraries/"+lib.Id, map[string]any{
		"rootOneshots": true,
		"oneshotDirs":  []string{},
	}, http.StatusOK, &updated)
	if !updated.RootOneshots || len(updated.OneshotDirs) != 0 {
		t.Fatalf("updated library = %+v", updated)
	}

	// Non-admin user must not see oneshotDirs.
	e.admin.json(http.MethodPost, "/api/v1/users", map[string]any{
		"name": "reader", "email": "reader@example.com", "password": "correct horse", "role": "user", "allLibraries": true,
	}, http.StatusCreated, nil)
	reader := e.login("reader", "correct horse")
	e.admin.json(http.MethodPatch, "/api/v1/libraries/"+lib.Id, map[string]any{
		"oneshotDirs": []string{"_oneshots"},
	}, http.StatusOK, nil)
	var viewerLib Library
	reader.json(http.MethodGet, "/api/v1/libraries/"+lib.Id, nil, http.StatusOK, &viewerLib)
	if len(viewerLib.OneshotDirs) != 0 {
		t.Fatalf("non-admin saw oneshotDirs: %v", viewerLib.OneshotDirs)
	}
}
