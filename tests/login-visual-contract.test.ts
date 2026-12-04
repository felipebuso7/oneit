import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/app/(auth)/login/page.tsx", "utf8");
const css = readFileSync("src/app/globals.css", "utf8");

describe("login visual and accessibility contract", () => {
  it("keeps the existing server action and accessible fields", () => {
    expect(page).toContain("import { login } from \"./actions\";");
    expect(page).toContain("<form action={login}");
    expect(page).toContain('htmlFor="email"');
    expect(page).toContain('htmlFor="password"');
    expect(page).toContain("PasswordInput");
    expect(page).toContain("LoginSubmitButton");
    expect(page).toContain("/forgot-password");
  });

  it("defines a solid, high-contrast surface and visible focus states", () => {
    expect(css).toContain(".oneit-login-card");
    expect(css).toContain("background: #fff");
    expect(css).toContain(".oneit-login-input:focus-visible");
    expect(css).toContain(".oneit-login-submit:focus-visible");
    expect(css).toContain(".oneit-login-input:-webkit-autofill");
  });
});
