import { afterEach, describe, expect, it, vi } from "vitest";
import { getMe, listConnections, logout, unlinkConnection } from "./auth";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("auth api", () => {
  it("loads the signed-in user and treats 401 as signed out", async () => {
    const user = {
      id: "u1",
      displayName: "Ada",
      avatarUrl: null,
      identities: [{ provider: "github", username: "ada", linkedAt: "2026-01-01T00:00:00.000Z" }],
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/me")) {
        return jsonResponse({ user: null, error: "Not signed in", providers: { github: true, google: false } }, 401);
      }
      return jsonResponse({ user, providers: { github: true, google: false } });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(getMe()).resolves.toEqual({
      user: null,
      providers: { github: true, google: false },
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ user, providers: { github: true, google: false } }));
    await expect(getMe()).resolves.toEqual({
      user,
      providers: { github: true, google: false },
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("/api/auth/me");
  });

  it("logs out, lists connections, and unlinks with relative /api URLs", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "POST") return new Response(null, { status: 204 });
      if (init?.method === "DELETE") return new Response(null, { status: 204 });
      if (url.endsWith("/connections")) {
        return jsonResponse({
          connections: [{ provider: "google", email: "ada@example.com", linkedAt: "2026-01-02T00:00:00.000Z" }],
        });
      }
      return jsonResponse({ error: "Not signed in" }, 401);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(logout()).resolves.toBeUndefined();
    await expect(listConnections()).resolves.toEqual([
      { provider: "google", email: "ada@example.com", linkedAt: "2026-01-02T00:00:00.000Z" },
    ]);
    await expect(unlinkConnection("google")).resolves.toBeUndefined();

    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([
      "/api/auth/logout",
      "/api/auth/connections",
      "/api/auth/connections/google",
    ]);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "POST", credentials: "same-origin" });
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({ method: "DELETE" });
  });
});
