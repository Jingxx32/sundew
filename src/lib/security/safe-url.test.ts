import assert from "node:assert/strict";
import test from "node:test";
import { isBlockedHostname, isPrivateOrReservedIp } from "./safe-url";

test("blocks loopback, private, CGNAT, link-local, metadata, and multicast IPv4 addresses", () => {
  for (const blocked of [
    "0.0.0.0",
    "10.0.0.1",
    "10.255.255.255",
    "100.64.0.1",
    "127.0.0.1",
    "127.1.2.3",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "224.0.0.1",
    "255.255.255.255",
  ]) {
    assert.equal(isPrivateOrReservedIp(blocked), true, `expected ${blocked} to be blocked`);
  }
});

test("allows public IPv4 and IPv6 addresses", () => {
  for (const pub of ["1.1.1.1", "8.8.8.8", "93.184.216.34", "172.32.0.1", "2606:4700:4700::1111"]) {
    assert.equal(isPrivateOrReservedIp(pub), false, `expected ${pub} to be allowed`);
  }
});

test("blocks IPv6 loopback, unique local, link-local, and IPv4-mapped private addresses", () => {
  for (const blocked of [
    "::1",
    "::",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    // WHATWG URL normalizes [::ffff:127.0.0.1] -> [::ffff:7f00:1]
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
  ]) {
    assert.equal(isPrivateOrReservedIp(blocked), true, `expected ${blocked} to be blocked`);
  }
});

test("blocks localhost and internal domain suffixes", () => {
  assert.equal(isBlockedHostname("localhost"), true);
  assert.equal(isBlockedHostname("sub.localhost"), true);
  assert.equal(isBlockedHostname("metadata.google.internal"), true);
  assert.equal(isBlockedHostname("nas.local"), true);
  assert.equal(isBlockedHostname("feeds.radiofrance.fr"), false);
});
