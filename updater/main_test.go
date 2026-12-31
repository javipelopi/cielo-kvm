package main

import (
	"archive/zip"
	"bufio"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"
)

const id = "347f4423-5234-4085-ba5b-f7dbd55ad91e"

// Only tests copy this binary into a temporary portable app. The child plays
// Electron's part in the readiness handshake without a window server.
func TestMain(m *testing.M) {
	if mode := os.Getenv("CIELO_TEST_BOOT"); mode != "" {
		switch os.Args[1] {
		case "--mock-parent":
			cmd := exec.Command("./cielo-update", strconv.Itoa(os.Getpid()), os.Args[2], "0.10.0")
			cmd.Stderr = os.Stderr
			in, _ := cmd.StdinPipe()
			out, _ := cmd.StdoutPipe()
			if err := cmd.Start(); err != nil {
				panic(err)
			}
			if line, _ := bufio.NewReader(out).ReadString('\n'); line != "READY\n" {
				panic("helper failed to stage")
			}
			fmt.Fprintln(in, "INSTALL")
			in.Close()
			// The app cannot be replaced before we quit.
			time.Sleep(150 * time.Millisecond)
			if _, err := os.Stat("../Cielo KVM/local"); err != nil {
				panic(err)
			}
		case "--cielo-update=" + id:
			if mode == "fail" {
				os.Exit(2)
			}
			if err := os.WriteFile("../"+prefix+id+"/started", []byte("0.10.0"), 0600); err != nil {
				panic(err)
			}
			time.Sleep(time.Second)
		case "--cielo-rollback":
			if err := os.WriteFile("rolled-back", []byte("yes"), 0600); err != nil {
				panic(err)
			}
		default:
			main()
		}
		return
	}
	os.Exit(m.Run())
}

type member struct {
	name string
	mode os.FileMode
	data string
}

func check(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func archive(t *testing.T, file string, entries ...member) string {
	out, err := os.Create(file)
	check(t, err)
	h := sha256.New()
	z := zip.NewWriter(io.MultiWriter(out, h))
	for _, e := range entries {
		head := &zip.FileHeader{Name: e.name}
		head.SetMode(e.mode)
		entry, err := z.CreateHeader(head)
		check(t, err)
		_, err = io.WriteString(entry, e.data)
		check(t, err)
	}
	check(t, z.Close())
	check(t, out.Close())
	return fmt.Sprintf("%x", h.Sum(nil))
}

func fixture(t *testing.T) (update, string) {
	t.Helper()
	if runtime.GOOS != "linux" || runtime.GOARCH != "amd64" {
		t.Skip("requires the Linux x64 portable app layout")
	}
	parent := t.TempDir()
	work := filepath.Join(parent, prefix+id)
	app := filepath.Join(parent, "Cielo KVM")
	check(t, os.Mkdir(work, 0700))
	exe, err := os.Executable()
	check(t, err)
	data, err := os.ReadFile(exe)
	check(t, err)
	check(t, os.WriteFile(filepath.Join(work, "cielo-update"), data, 0755))
	check(t, os.MkdirAll(filepath.Join(app, "resources/app/assets"), 0755))
	check(t, os.WriteFile(filepath.Join(app, "local"), []byte("user data"), 0600))
	var files []member
	for _, e := range []member{
		{"cielo-kvm", 0755, string(data)},
		{"resources/app/cielo-update", 0755, string(data)},
		{"resources/app/main.cjs", 0644, "startup"},
		{"resources/app/package.json", 0644, `{"name":"cielo-kvm","main":"main.cjs","version":"0.9.0"}`},
		{"resources/app/assets/release.txt", 0644, "0.9.0"},
	} {
		check(t, os.WriteFile(filepath.Join(app, e.name), []byte(e.data), e.mode))
		e.name = "Cielo KVM/" + e.name
		if e.mode == 0644 {
			e.data = strings.ReplaceAll(e.data, "0.9.0", "0.10.0")
		}
		files = append(files, e)
	}
	job := update{platforms["linux"], app, filepath.Join(work, "Cielo KVM"),
		filepath.Join(work, "previous"), filepath.Join(work, "started"), id, "0.10.0"}
	return job, archive(t, filepath.Join(work, "update.zip"), files...)
}

func TestInstallAndRestart(t *testing.T) {
	for _, mode := range []string{"success", "fail"} {
		t.Run(mode, func(t *testing.T) {
			u, digest := fixture(t)
			cmd := exec.Command(filepath.Join(u.app, u.exe), "--mock-parent", digest)
			cmd.Dir = filepath.Dir(u.stage)
			cmd.Env = append(os.Environ(), "CIELO_TEST_BOOT="+mode)
			if output, err := cmd.CombinedOutput(); err != nil {
				t.Fatalf("handoff failed: %v, %s", err, output)
			}
			witness, old, want := u.started, u.previous, u.expected
			if mode == "fail" {
				witness, old, want = filepath.Join(u.app, "rolled-back"), u.app, "0.9.0"
			}
			deadline := time.Now().Add(8 * time.Second)
			for {
				if _, err := os.Stat(witness); err == nil {
					break
				}
				if time.Now().After(deadline) {
					t.Fatal("app did not restart")
				}
				time.Sleep(50 * time.Millisecond)
			}
			got, err := u.version(u.app)
			check(t, err)
			if got != want {
				t.Fatalf("version %s, expected %s", got, want)
			}
			b, err := os.ReadFile(filepath.Join(old, "local"))
			if err != nil || string(b) != "user data" {
				t.Fatal("local files not preserved")
			}
			if _, err := os.Stat(filepath.Join(cmd.Dir, "update.zip")); !os.IsNotExist(err) {
				t.Fatal("archive left behind")
			}
			if mode == "success" && !matches(filepath.Join(cmd.Dir, "complete"), want) {
				t.Fatal("missing success marker")
			}
		})
	}
}

func TestRefusalLeavesCurrentAppInPlace(t *testing.T) {
	for _, mode := range []string{"cancel", "digest", "wrong version", "different app", "rollback attempt"} {
		t.Run(mode, func(t *testing.T) {
			u, digest := fixture(t)
			switch mode {
			case "digest":
				digest = strings.Repeat("a", 64)
			case "wrong version":
				u.expected = "0.11.0"
			case "different app":
				check(t, os.Remove(filepath.Join(u.app, "resources/app/package.json")))
			case "rollback attempt":
				u.expected = "0.8.3-final"
			}
			ready := false
			err := u.install(digest, func() error { ready = true; return errors.New("cancel") })
			if err == nil || ready != (mode == "cancel") {
				t.Fatalf("unexpected result %v, ready %t", err, ready)
			}
			if _, err := os.Stat(u.stage); !os.IsNotExist(err) {
				t.Fatal("staging files left behind")
			}
			if _, err := os.Stat(filepath.Join(u.app, "local")); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestArchivePathsAndFrameworkLinks(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("macOS links require a Unix host")
	}
	p := platforms["darwin"]
	base := p.folder + "/"
	valid := member{base + "Versions/A/Content", 0755, "library"}
	links := []member{{base + "Current", os.ModeSymlink | 0777, "Versions/A"}, {base + "Lib", os.ModeSymlink | 0777, "Current/Content"}}
	for _, bad := range []member{
		{base + "../other", 0644, "data"},
		{base + "C:\\other", 0644, "data"},
		{base + "bad", os.ModeSymlink | 0777, "../outside"},
		{base + "bad", os.ModeSymlink | 0777, "/tmp"},
		{base + "bad", os.ModeSymlink | 0777, "nonexistent"},
		{base + "bad", os.ModeNamedPipe | 0600, ""},
		{base + "Current/other", 0644, "data"},
		valid,
	} {
		folder := t.TempDir()
		file := filepath.Join(t.TempDir(), "update.zip")
		digest := archive(t, file, valid, links[0], links[1], bad)
		if extract(file, folder, digest, p) == nil {
			t.Errorf("accepted %s", bad.name)
		}
	}
	folder := t.TempDir()
	file := filepath.Join(t.TempDir(), "update.zip")
	digest := archive(t, file, valid, links[0], links[1])
	check(t, extract(file, folder, digest, p))
	info, err := os.Stat(filepath.Join(folder, "Lib"))
	check(t, err)
	if info.Mode()&0111 == 0 {
		t.Fatal("executable bit lost")
	}
}

func TestReleaseOrder(t *testing.T) {
	if !newer("1.0.1-final", "1.0.1") || newer("1.0.1-final", "1.0.1-final") ||
		newer("1.0.1", "1.0.1-final") || !newer("1.10.0", "1.9.99-final") ||
		newer("1.0.2-beta", "1.0.1") || newer("1.00.2", "1.0.1") {
		t.Fatal("unexpected release ordering")
	}
}

func TestPreviousInstallCleanup(t *testing.T) {
	for _, mode := range []string{"unchanged", "extra file", "modified", "in progress"} {
		t.Run(mode, func(t *testing.T) {
			base := t.TempDir()
			work := filepath.Join(base, prefix+id)
			other := filepath.Join(base, prefix+"433f3c59-2319-4474-bb5c-ce985664f51e")
			u := update{
				platform: platforms["linux"], app: filepath.Join(base, "Cielo KVM"),
				previous: filepath.Join(work, "previous"), started: filepath.Join(work, "started"),
				token: id, expected: "0.10.0",
			}
			check(t, os.MkdirAll(u.previous, 0700))
			check(t, os.Mkdir(other, 0700))
			write := func(path, value string) {
				check(t, os.WriteFile(path, []byte(value), 0600))
			}
			write(filepath.Join(u.previous, "file"), "packaged")
			original, err := inventory(u.previous)
			check(t, err)
			write(filepath.Join(other, "started"), "0.9.0")
			write(filepath.Join(other, "installed.sha256"), original)
			write(filepath.Join(other, "unrelated"), "precious")
			if mode != "in progress" {
				write(filepath.Join(other, "complete"), "0.9.0")
			}
			if mode == "extra file" {
				write(filepath.Join(u.previous, "mine"), "personal")
			}
			if mode == "modified" {
				write(filepath.Join(u.previous, "file"), "personal")
			}
			u.finish("0.9.0", strings.Repeat("f", 64))
			_, err = os.Stat(u.previous)
			if os.IsNotExist(err) != (mode == "unchanged") {
				t.Fatalf("unexpected backup status: %v", err)
			}
			if !matches(filepath.Join(other, "unrelated"), "precious") {
				t.Fatal("removed unrelated file")
			}
			if mode == "in progress" && !matches(filepath.Join(other, "started"), "0.9.0") {
				t.Fatal("interfered with active update")
			}
		})
	}
}

// During release packaging, exercise the exact archives built in this job
// through the same extraction and validation path used on installed systems.
func TestReleaseArchives(t *testing.T) {
	dir := os.Getenv("CIELO_ARCHIVES")
	if dir == "" {
		t.Skip("no release archive directory supplied")
	}
	b, err := os.ReadFile("../app/src/main/assets/release.txt")
	check(t, err)
	expected := strings.TrimSpace(string(b))
	found := false
	for target, system := range map[string]string{
		"Linux-x64": "linux", "Windows-x64": "windows",
		"macOS-arm64": "darwin", "macOS-x64": "darwin",
	} {
		file := filepath.Join(dir, "Cielo-KVM-"+strings.TrimSuffix(expected, "-final")+"-"+target+".zip")
		if _, err := os.Stat(file); os.IsNotExist(err) {
			continue
		}
		found = true
		t.Run(target, func(t *testing.T) {
			p := platforms[system]
			p.arch = "amd64"
			if target == "macOS-arm64" {
				p.arch = "arm64"
			}
			f, err := os.Open(file)
			check(t, err)
			h := sha256.New()
			_, err = io.Copy(h, f)
			check(t, err)
			check(t, f.Close())
			stage := t.TempDir()
			check(t, extract(file, stage, fmt.Sprintf("%x", h.Sum(nil)), p))
			got, err := p.version(stage)
			check(t, err)
			if got != expected {
				t.Fatalf("version %s, expected %s", got, expected)
			}
			_, err = inventory(stage)
			check(t, err)
		})
	}
	if !found {
		t.Fatalf("no packages found for release %s in %s", expected, dir)
	}
}
