package main

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// Keep the inventory outside the app so it cannot change a signed Mac bundle.
// WalkDir orders the entries and never follows links. Unexpected or unreadable
// contents always opt the folder out of pruning.
func inventory(dir string) (string, error) {
	h := sha256.New()
	var count int
	budget := int64(1536 << 20)
	err := filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		count++
		if count > 20000 || (path == dir && !d.IsDir()) {
			return errors.New("unexpected installation contents")
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		fmt.Fprintf(h, "%q %o ", rel, info.Mode())
		switch {
		case d.IsDir():
		case info.Mode()&fs.ModeSymlink != 0:
			dest, err := os.Readlink(path)
			if err != nil {
				return err
			}
			fmt.Fprintf(h, "%q", dest)
		case info.Mode().IsRegular() && info.Size() <= budget:
			budget -= info.Size()
			f, err := os.Open(path)
			if err != nil {
				return err
			}
			fmt.Fprintf(h, "%d ", info.Size())
			n, err := io.Copy(h, io.LimitReader(f, info.Size()+1))
			f.Close()
			if err != nil || n != info.Size() {
				return errors.New("file changed during inventory")
			}
		default:
			return errors.New("unexpected installation file")
		}
		fmt.Fprintln(h)
		return nil
	})
	return fmt.Sprintf("%x", h.Sum(nil)), err
}

func matches(path, value string) bool {
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() > 256 {
		return false
	}
	data, err := os.ReadFile(path)
	return err == nil && strings.TrimSpace(string(data)) == value
}

// Called only after the replacement has acknowledged a healthy launch. Remove
// only our own rollback copy and only if it exactly matches a previous install
// by this helper. Never discard a manual install or another work area's backup.
func (u update) finish(old, snapshot string) {
	parent := filepath.Dir(u.app)
	entries, _ := os.ReadDir(parent)
	for _, entry := range entries {
		token, ok := strings.CutPrefix(entry.Name(), prefix)
		if !ok || !entry.IsDir() || token == u.token || !uuid.MatchString(token) {
			continue
		}
		dir := filepath.Join(parent, entry.Name())
		if !matches(filepath.Join(dir, "started"), old) || !matches(filepath.Join(dir, "complete"), old) {
			continue
		}
		previous, err := inventory(u.previous)
		if err == nil && matches(filepath.Join(dir, "installed.sha256"), previous) {
			os.RemoveAll(u.previous)
			// Prior helper copies can now be removed on Windows too. The
			// directory itself is removed only if nothing else remains.
			if area, err := os.OpenRoot(dir); err == nil {
				for _, name := range []string{u.helper(), "started", "installed.sha256", "complete"} {
					area.Remove(name)
				}
				area.Close()
				os.Remove(dir)
			}
		}
		break
	}
	work := filepath.Dir(u.started)
	if snapshot != "" && os.WriteFile(filepath.Join(work, "installed.sha256"), []byte(snapshot), 0600) == nil {
		os.WriteFile(filepath.Join(work, "complete"), []byte(u.expected), 0600)
	}
}
