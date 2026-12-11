// Package counter keeps named counters in Redis.
package counter

import (
	"bufio"
	"fmt"
	"net"
	"strconv"
	"strings"
)

// Counter talks to one Redis server.
type Counter struct {
	conn   net.Conn
	reader *bufio.Reader
}

// Open connects to the Redis server at addr (host:port).
func Open(addr string) (*Counter, error) {
	conn, err := net.Dial("tcp", addr)
	if err != nil {
		return nil, err
	}
	return &Counter{conn: conn, reader: bufio.NewReader(conn)}, nil
}

// Close closes the connection.
func (c *Counter) Close() error { return c.conn.Close() }

func (c *Counter) command(args ...string) (string, error) {
	var b strings.Builder
	fmt.Fprintf(&b, "*%d\r\n", len(args))
	for _, a := range args {
		fmt.Fprintf(&b, "$%d\r\n%s\r\n", len(a), a)
	}
	if _, err := c.conn.Write([]byte(b.String())); err != nil {
		return "", err
	}
	line, err := c.reader.ReadString('\n')
	if err != nil {
		return "", err
	}
	line = strings.TrimSpace(line)
	if strings.HasPrefix(line, "-") {
		return "", fmt.Errorf("redis: %s", line[1:])
	}
	return line, nil
}

// Increment adds one to the named counter and returns the new value.
func (c *Counter) Increment(name string) (int, error) {
	reply, err := c.command("INCR", name)
	if err != nil {
		return 0, err
	}
	return strconv.Atoi(strings.TrimPrefix(reply, ":"))
}

// Reset sets the named counter to zero.
func (c *Counter) Reset(name string) error {
	_, err := c.command("SET", name, "0")
	return err
}
