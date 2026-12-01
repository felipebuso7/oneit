import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function filesUnder(root: string): string[] {
  return readdirSync(root).flatMap((name) => {
    const path = join(root, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  }).filter((path) => /\.(ts|tsx)$/.test(path));
}

describe("fronteira de persistência da produção", () => {
  it("usa armazenamento local somente para rascunho efêmero do atendimento", () => {
    const roots = [
      "src/app/api",
      "src/app/(portal)",
      "src/app/field-service",
      "src/lib/field-service",
      "src/components/field-service",
    ];
    const offenders = roots.flatMap((root) => filesUnder(root).filter((path) => readFileSync(path, "utf8").includes("localStorage") && !path.endsWith("partner-execution-flow.tsx")));
    expect(offenders).toEqual([]);
    const draftSource = readFileSync("src/components/field-service/partner-execution-flow.tsx", "utf8");
    expect(draftSource).toContain("oneit:field-draft:");
    expect(draftSource).not.toContain("oneit:field-draft:${accessToken}");
  });

  it("não importa telas ou componentes demo nos caminhos operacionais autenticados", () => {
    const roots = ["src/app/api", "src/app/(portal)", "src/app/field-service", "src/lib/field-service", "src/components/field-service"];
    const offenders = roots.flatMap((root) => filesUnder(root).filter((path) => {
      const source = readFileSync(path, "utf8");
      return /@\/app\/demo(?:\/|['\"])/.test(source) || /@\/components\/demo(?:-|\/)/.test(source);
    }));
    expect(offenders).toEqual([]);
  });
});
