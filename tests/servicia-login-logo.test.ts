import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const login = readFileSync("src/app/(auth)/login/page.tsx", "utf8");
const technician = readFileSync("src/components/field-service/partner-execution-flow.tsx", "utf8");
const styles = readFileSync("src/app/(auth)/login/login-brand.module.css", "utf8");

describe("logo oficial da Servicia nas telas de acesso", () => {
  it("inclui o arquivo oficial no repositório", () => {
    expect(existsSync("public/servicia-logo-field-white.png")).toBe(true);
  });

  it("usa o mesmo logo branco no login e na jornada mobile do técnico", () => {
    expect(login).toContain('src="/servicia-logo-field-white.png"');
    expect(technician).toContain('src="/servicia-logo-field-white.png"');
    expect(login).toContain('src="/brand/oneit-white.png"');
    expect(login).toContain("width={1582} height={376}");
    expect(technician).toContain("width={1582} height={376}");
  });

  it("mantém proporção e contraste em desktop e mobile", () => {
    expect(styles).toContain("object-fit: contain");
    expect(styles).toContain("background: #062c59");
    expect(styles).toContain("height: 80px !important");
    expect(styles).toContain("height: 64px !important");
    expect(styles).toContain("@media (max-width: 360px)");
  });
});
