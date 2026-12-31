// Cielo copies this helper out of the application before updating. It runs with
// the user's normal permissions, independently of the Electron runtime it moves.
package main

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const prefix = ".cielo-update-"

var (
	uuid    = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
	release = regexp.MustCompile("^(0|[1-9][0-9]{0,8})[.](0|[1-9][0-9]{0,8})[.](0|[1-9][0-9]{0,8})(-final)?$")
)

func newer(next, current string) bool {
	a, b := release.FindStringSubmatch(next), release.FindStringSubmatch(current)
	if a == nil || b == nil {
		return false
	}
	for i := 1; i <= 3; i++ {
		x, _ := strconv.Atoi(a[i])
		y, _ := strconv.Atoi(b[i])
		if x != y {
			return x > y
		}
	}
	return a[4] != "" && b[4] == ""
}

func main() {
	err := run()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	if len(os.Args) != 4 {
		return errors.New("expected parent PID, SHA-256 and release")
	}
	pid, err := strconv.Atoi(os.Args[1])
	if err != nil || pid <= 0 || pid != os.Getppid() {
		return errors.New("Cielo parent process is unavailable")
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	work := filepath.Dir(exe)
	token := strings.TrimPrefix(filepath.Base(work), prefix)
	if !strings.HasPrefix(filepath.Base(work), prefix) || !uuid.MatchString(token) {
		return errors.New("expected a private Cielo staging folder")
	}
	p, ok := platforms[runtime.GOOS]
	if !ok {
		return errors.New("unsupported platform")
	}
	app := filepath.Join(filepath.Dir(work), p.folder)
	job := update{p, app, filepath.Join(work, p.folder), filepath.Join(work, "previous"),
		filepath.Join(work, "started"), token, os.Args[3]}
	return job.install(os.Args[2], func() error { return handoff(pid) })
}

// Require an explicit handoff. Dropping the pipe, for instance on cancellation
// during staging, must never cause an installation.
func handoff(pid int) error {
	// On Windows only the process handle reliably identifies the original
	// parent after it exits. On Unix an orphaned helper is reparented.
	parent, err := os.FindProcess(pid)
	if err != nil {
		return err
	}
	defer parent.Release()
	if _, err := fmt.Println("READY"); err != nil {
		return err
	}
	line, err := bufio.NewReader(io.LimitReader(os.Stdin, 8)).ReadString('\n')
	if err != nil || line != "INSTALL\n" {
		return errors.New("installation cancelled")
	}
	exited := make(chan error, 1)
	go func() {
		if runtime.GOOS == "windows" {
			_, err := parent.Wait()
			exited <- err
			return
		}
		for os.Getppid() == pid {
			time.Sleep(100 * time.Millisecond)
		}
		exited <- nil
	}()
	select {
	case err := <-exited:
		return err
	case <-time.After(45 * time.Second):
		return errors.New("Cielo did not quit")
	}
}

type update struct {
	platform
	app, stage, previous, started string
	token, expected               string
}

func (u update) install(digest string, commit func() error) error {
	old, err := os.Lstat(u.app)
	if err != nil || !old.IsDir() {
		return errors.New("expected a dedicated Cielo installation directory")
	}
	v, err := u.version(u.app)
	if err != nil || !newer(u.expected, v) {
		return errors.New("cannot upgrade this installation to the requested version")
	}
	for _, name := range []string{u.started, u.previous} {
		if _, err := os.Lstat(name); !os.IsNotExist(err) {
			return errors.New("update directory has already been used")
		}
	}
	if err := os.Mkdir(u.stage, 0755); err != nil {
		return err
	}
	defer os.RemoveAll(u.stage)
	archive := filepath.Join(filepath.Dir(u.stage), "update.zip")
	err = extract(archive, u.stage, digest, u.platform)
	os.Remove(archive)
	if err != nil {
		return err
	}
	if v, err := u.version(u.stage); err != nil || v != u.expected {
		return errors.New("unexpected Cielo package or release")
	}
	snapshot, err := inventory(u.stage)
	if err != nil {
		return err
	}
	if err := commit(); err != nil {
		return err
	}
	current, err := os.Lstat(u.app)
	if err != nil || !os.SameFile(old, current) {
		return errors.New("installation changed during staging")
	}
	if err := move(u.app, u.previous); err != nil {
		return errors.Join(err, u.reopen())
	}
	err = move(u.stage, u.app)
	if err == nil {
		err = u.start()
		if err == nil {
			u.finish(v, snapshot)
			return nil
		}
		if undo := move(u.app, u.stage); undo != nil {
			return errors.Join(err, undo)
		}
	}
	if undo := move(u.previous, u.app); undo != nil {
		return errors.Join(err, undo)
	}
	return errors.Join(err, u.reopen())
}

// Windows can retain locks for a short time after Electron exits.
func move(from, to string) error {
	deadline := time.Now().Add(12 * time.Second)
	for {
		if _, err := os.Lstat(to); !os.IsNotExist(err) {
			return errors.New("destination already exists")
		}
		err := os.Rename(from, to)
		if err == nil || runtime.GOOS != "windows" || time.Now().After(deadline) {
			return err
		}
		time.Sleep(200 * time.Millisecond)
	}
}

func (u update) launch(arg string) (*exec.Cmd, error) {
	cmd := exec.Command(filepath.Join(u.app, u.exe), arg)
	cmd.Dir = u.app
	return cmd, cmd.Start()
}

func (u update) reopen() error {
	cmd, err := u.launch("--cielo-rollback")
	if err != nil {
		return err
	}
	return cmd.Process.Release()
}

// A successful process launch alone doesn't mean that the window rendered.
// Roll back if the new process exits early or fails to report a healthy startup.
func (u update) start() error {
	cmd, err := u.launch("--cielo-update=" + u.token)
	if err != nil {
		return err
	}
	done := make(chan struct{})
	go func() { cmd.Wait(); close(done) }()
	check := time.NewTicker(200 * time.Millisecond)
	defer check.Stop()
	deadline := time.After(time.Minute)
	for {
		select {
		case <-check.C:
			if matches(u.started, u.expected) {
				return nil
			}
		case <-done:
			if matches(u.started, u.expected) {
				return nil
			}
			return errors.New("new version closed before startup completed")
		case <-deadline:
			if matches(u.started, u.expected) {
				return nil
			}
			if err := cmd.Process.Kill(); err == nil {
				<-done
			}
			return errors.New("new version did not finish startup")
		}
	}
}
