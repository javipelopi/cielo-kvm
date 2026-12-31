package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// Verify and extract from the same handle. The caller creates an empty directory
// on the installation volume. No archive entry is written to the running app.
func extract(file, stage, digest string, p platform) error {
	f, err := os.Open(file)
	if err != nil {
		return err
	}
	defer f.Close()
	const maxZIP = 512 << 20
	hash := sha256.New()
	size, err := io.Copy(hash, io.LimitReader(f, maxZIP+1))
	if err != nil || size > maxZIP || hex.EncodeToString(hash.Sum(nil)) != digest {
		return errors.New("incorrect package digest or size")
	}
	z, err := zip.NewReader(f, size)
	if err != nil || len(z.File) > 10000 {
		return errors.New("invalid package archive")
	}
	root, err := os.OpenRoot(stage)
	if err != nil {
		return err
	}
	defer root.Close()
	var links []struct{ name, target string }
	budget := uint64(1536 << 20)
	for _, entry := range z.File {
		if entry.Name == p.folder+"/" {
			continue
		}
		rel, ok := strings.CutPrefix(entry.Name, p.folder+"/")
		name, err := filepath.Localize(strings.TrimSuffix(rel, "/"))
		if !ok || err != nil || name == "." || strings.ContainsAny(rel, "\\:\x00") || entry.UncompressedSize64 > budget {
			return errors.New("invalid entry in update package")
		}
		budget -= entry.UncompressedSize64
		dir := filepath.Dir(name)
		if entry.FileInfo().IsDir() {
			dir = name
		}
		if err := os.MkdirAll(filepath.Join(stage, dir), 0755); err != nil {
			return err
		}
		switch {
		case entry.Mode().IsDir():
		case entry.Mode().IsRegular():
			if err := writeEntry(root, name, entry); err != nil {
				return err
			}
		case entry.Mode().Type() == os.ModeSymlink && p.os == "darwin":
			if entry.UncompressedSize64 > 4096 {
				return errors.New("oversized framework link")
			}
			source, err := entry.Open()
			if err != nil {
				return err
			}
			data, err := io.ReadAll(io.LimitReader(source, 4097))
			source.Close()
			target := string(data)
			if err != nil || len(data) > 4096 || target == "" || filepath.IsAbs(target) ||
				!filepath.IsLocal(filepath.Join(dir, target)) {
				return errors.New("invalid framework link")
			}
			links = append(links, struct{ name, target string }{name, target})
		default:
			return errors.New("unexpected file type in update")
		}
	}

	// Electron's macOS frameworks use relative links. Create these last, so
	// extraction never writes through one. Resolve even chained links via Root.
	for _, link := range links {
		if err := os.Symlink(link.target, filepath.Join(stage, link.name)); err != nil {
			return err
		}
	}
	for _, link := range links {
		if _, err := root.Stat(link.name); err != nil {
			return err
		}
	}
	return nil
}

func writeEntry(root *os.Root, name string, entry *zip.File) error {
	in, err := entry.Open()
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := root.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_EXCL, entry.Mode().Perm()&0755|0600)
	if err != nil {
		return err
	}
	want := int64(entry.UncompressedSize64)
	n, copyErr := io.Copy(out, io.LimitReader(in, want+1))
	closeErr := out.Close()
	if copyErr != nil || n != want {
		return errors.New("incomplete update file")
	}
	return closeErr
}

type platform struct {
	os, folder, exe, resources, arch string
}

var platforms = map[string]platform{
	"linux":   {"linux", "Cielo KVM", "cielo-kvm", "resources/app", "amd64"},
	"windows": {"windows", "Cielo KVM", "Cielo KVM.exe", "resources/app", "amd64"},
	"darwin":  {"darwin", "Cielo KVM.app", "Contents/MacOS/Cielo KVM", "Contents/Resources/app", runtime.GOARCH},
}

// Match the executable headers checked by mac/package.py without running code
// from the download during validation.
func (p platform) binary(f *os.File) bool {
	var h [64]byte
	if _, err := io.ReadFull(f, h[:]); err != nil {
		return false
	}
	le := binary.LittleEndian
	switch p.os {
	case "darwin":
		cpu := le.Uint32(h[4:8])
		return le.Uint32(h[:4]) == 0xfeedfacf &&
			((p.arch == "arm64" && cpu == 0x0100000c) || (p.arch == "amd64" && cpu == 0x01000007))
	case "windows":
		var signature [6]byte
		_, err := f.ReadAt(signature[:], int64(le.Uint32(h[60:])))
		return err == nil && string(h[:2]) == "MZ" && string(signature[:]) == "PE\x00\x00\x64\x86"
	default:
		return string(h[:6]) == "\x7fELF\x02\x01" && le.Uint16(h[18:20]) == 62
	}
}

func (p platform) checkBinary(root *os.Root, name string) error {
	exe, err := root.Open(filepath.FromSlash(name))
	if err != nil {
		return err
	}
	defer exe.Close()
	fi, err := exe.Stat()
	if err != nil || !fi.Mode().IsRegular() || (p.os != "windows" && fi.Mode()&0111 == 0) || !p.binary(exe) {
		return errors.New("wrong executable for this platform")
	}
	return nil
}

func (p platform) helper() string {
	if p.os == "windows" {
		return "cielo-update.exe"
	}
	return "cielo-update"
}

func (p platform) version(folder string) (string, error) {
	root, err := os.OpenRoot(folder)
	if err != nil {
		return "", err
	}
	defer root.Close()
	for _, name := range []string{p.exe, filepath.Join(p.resources, p.helper())} {
		if err := p.checkBinary(root, name); err != nil {
			return "", err
		}
	}
	read := func(name string) ([]byte, error) {
		f, err := root.Open(filepath.Join(p.resources, name))
		if err != nil {
			return nil, err
		}
		defer f.Close()
		return io.ReadAll(io.LimitReader(f, 16384))
	}
	b, err := read("package.json")
	var pkg struct{ Name, Main, Version string }
	if err != nil || json.Unmarshal(b, &pkg) != nil || pkg.Name != "cielo-kvm" || pkg.Main != "main.cjs" {
		return "", errors.New("not a Cielo KVM installation")
	}
	if fi, err := root.Stat(filepath.Join(p.resources, pkg.Main)); err != nil || !fi.Mode().IsRegular() {
		return "", errors.New("missing Cielo KVM entry point")
	}
	b, err = read("assets/release.txt")
	version := strings.TrimSpace(string(b))
	if err != nil || !release.MatchString(version) || strings.TrimSuffix(version, "-final") != pkg.Version {
		return "", errors.New("inconsistent Cielo KVM version")
	}
	return version, nil
}
