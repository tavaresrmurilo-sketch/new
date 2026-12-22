import { describe, expect, it } from "vitest";
import { anonymizeIp, networkOf } from "@/lib/auth/rate-limit";

describe("rede de um endereço (chave dos limites de tentativas)", () => {
  it("IPv4 conta por endereço; IPv6, pelo bloco /64 que uma conexão recebe inteiro", () => {
    expect(networkOf("203.0.113.7")).toBe("203.0.113.7");
    expect(networkOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
    const home = "2001:db8:1:2::/64";
    for (const ip of ["2001:db8:1:2::1", "2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:0DB8:0001:0002::9", "[2001:db8:1:2::5]", "2001:db8:1:2::1%eth0"]) expect(networkOf(ip), ip).toBe(home);
    expect(networkOf("2001:db8:1:3::1")).not.toBe(home);
    expect(networkOf("::1")).toBe("0:0:0:0::/64");
    expect(networkOf("desconhecido")).toBe("desconhecido");
  });

  it("a chave guardada não contém o endereço", () => {
    const key = anonymizeIp("203.0.113.7");
    expect(key).not.toContain("203");
    expect(key).toHaveLength(22);
    expect(anonymizeIp("2001:db8:1:2::1")).toBe(anonymizeIp("2001:db8:1:2:ffff::1"));
  });
});
