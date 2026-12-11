package counter

import (
	"os"
	"testing"
	"time"
	"fmt"
)

func open(t *testing.T) *Counter {
	t.Helper()
	addr := os.Getenv("REDIS_ADDR")
	if addr == "" {
		addr = "127.0.0.1:6379"
	}
	c, err := Open(addr)
	if err != nil {
		t.Fatalf("Redis is required for these tests: %v", err)
	}
	t.Cleanup(func() { c.Close() })
	return c
}

func TestIncrement(t *testing.T) {
	c := open(t)
	name := fmt.Sprintf("test:%d", time.Now().UnixNano())
	for want := 1; want <= 2; want++ {
		got, err := c.Increment(name)
		if err != nil || got != want {
			t.Fatalf("got %d, %v; want %d", got, err, want)
		}
	}
}
