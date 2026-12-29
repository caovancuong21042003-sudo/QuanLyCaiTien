import { createServer } from "vite";
import { writeFile } from "node:fs/promises";

const path = process.argv[2];
if (!path) throw new Error("Usage: node scripts/export-configuration-seed.mjs <output.json>");
const server = await createServer({ configFile: false, server: { middlewareMode: true } });
try {
  const { createSeedState } = await server.ssrLoadModule("/test-data/seed.ts");
  const { configurationData } = await server.ssrLoadModule("/app/services/configuration-api.ts");
  await writeFile(path, JSON.stringify(configurationData(createSeedState()), null, 2), "utf8");
  if (process.argv[3]) {
    const { projectData } = await server.ssrLoadModule("/app/services/project-data-api.ts");
    await writeFile(
      process.argv[3],
      JSON.stringify(projectData(createSeedState()), null, 2),
      "utf8",
    );
  }
} finally {
  await server.close();
}
