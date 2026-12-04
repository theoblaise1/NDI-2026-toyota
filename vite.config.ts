import { defineConfig } from "vite";
import { cspPlugin } from "./src/build/csp";

// La page publiée porte une politique de sécurité du contenu stricte (voir src/build/csp.ts).
export default defineConfig({
  plugins: [cspPlugin()],
});
