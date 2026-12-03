import { describe, expect, it } from "vitest";
import callFile from "../../.github/workflows/call-tps-challenge.yml?raw";

/**
 * Poka-yoke : le fichier d'appel Toyota est vérifié par hash à chaque exécution et toute
 * modification disqualifie l'équipe. Ce test arrête la ligne en local avant le push.
 * La normalisation reproduit celle du contrôle de conformité Toyota.
 */
const EXPECTED_SHA256 = "29b84125879d517c41870ff0e7e0b95ade61cd1015a9805452020e3b4cd32dc8";

function normalize(content: string): string {
  const lines = content.split("\n").map((line) => line.replace(/\r$/, "").replace(/[ \t]+$/, ""));
  while (lines.length > 0 && lines.at(-1) === "") {
    lines.pop();
  }
  return `${lines.join("\n")}\n`;
}

async function sha256(content: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("fichier d'appel Toyota", () => {
  it("reste strictement identique au fichier remis à l'inscription", async () => {
    expect(await sha256(normalize(callFile))).toBe(EXPECTED_SHA256);
  });

  it("normalise les fins de ligne Windows et les espaces de fin comme le contrôle Toyota", () => {
    expect(normalize("a  \r\nb\t\r\n\r\n")).toBe("a\nb\n");
  });
});
