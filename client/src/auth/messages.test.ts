import { describe, expect, it } from "vitest";
import { authErrorMessage } from "./messages";

describe("sign-in error messages", () => {
  it("maps callback codes to readable text", () => {
    expect(authErrorMessage(null)).toBeNull();
    expect(authErrorMessage("access_denied")).toBe("Sign-in was cancelled.");
    expect(authErrorMessage("state_mismatch")).toMatch(/could not be verified/);
    expect(authErrorMessage("identity_in_use")).toMatch(/different user/);
    expect(authErrorMessage("provider_already_linked")).toMatch(/different account/);
    expect(authErrorMessage("oauth_failed")).toBe("Sign-in failed. Try again.");
    expect(authErrorMessage("nope")).toBe("Sign-in failed. Try again.");
  });
});
