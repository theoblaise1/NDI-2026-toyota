import { describe, expect, it } from "vitest";
import { CONTENT_SECURITY_POLICY, cspPlugin, cspTag } from "./csp";

function directives(policy: string): Map<string, string> {
  return new Map(
    policy.split(";").map((directive) => {
      const [name = "", ...sources] = directive.trim().split(/\s+/);
      return [name, sources.join(" ")];
    }),
  );
}

describe("CONTENT_SECURITY_POLICY", () => {
  const policy = directives(CONTENT_SECURITY_POLICY);

  it("n'autorise par défaut que le site lui-même", () => {
    expect(policy.get("default-src")).toBe("'self'");
  });

  it("refuse tout script et tout style en ligne", () => {
    expect(policy.get("script-src")).toBe("'self'");
    expect(policy.get("style-src")).toBe("'self'");
    expect(CONTENT_SECURITY_POLICY).not.toContain("unsafe-inline");
    expect(CONTENT_SECURITY_POLICY).not.toContain("unsafe-eval");
  });

  it("ferme les objets, la réécriture de base et les cibles de formulaire", () => {
    expect(policy.get("object-src")).toBe("'none'");
    expect(policy.get("base-uri")).toBe("'none'");
    expect(policy.get("form-action")).toBe("'none'");
  });
});

describe("cspTag", () => {
  it("pose la politique dans une balise meta, en tête de head", () => {
    expect(cspTag()).toEqual({
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
      injectTo: "head-prepend",
    });
  });

  it("accepte une autre politique", () => {
    expect(cspTag("default-src 'none'").attrs).toMatchObject({ content: "default-src 'none'" });
  });
});

describe("cspPlugin", () => {
  it("ne s'applique qu'à la construction, pas au serveur de développement", () => {
    expect(cspPlugin().apply).toBe("build");
  });

  it("ajoute la balise de la politique à la page", () => {
    const plugin = cspPlugin("default-src 'self'");
    const transform = plugin.transformIndexHtml;

    expect(typeof transform).toBe("function");
    if (typeof transform === "function") {
      expect(transform.call(undefined as never, "", undefined as never)).toEqual([
        cspTag("default-src 'self'"),
      ]);
    }
  });
});
