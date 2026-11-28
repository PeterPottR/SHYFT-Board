import { describe, expect, it } from "vitest";
import { isPublicAddress } from "./ssrf";

describe("isPublicAddress", () => {
  it("blocks loopback, private, link-local, metadata and reserved ranges", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.9.9",
      "192.168.1.1",
      "169.254.169.254",
      "0.0.0.0",
      "100.64.0.1",
      "224.0.0.1",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "not-an-ip",
    ])
      expect(isPublicAddress(ip), ip).toBe(false);
  });
  it("allows public addresses", () => {
    for (const ip of ["151.101.0.84", "8.8.8.8", "172.32.0.1", "2606:4700::6810:84e5"])
      expect(isPublicAddress(ip), ip).toBe(true);
  });
});
