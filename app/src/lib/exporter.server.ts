import fs from "node:fs";
import path from "node:path";
import { ExportArtifact, generateExportArtifact } from "./exporter";
import { getRepoPaths } from "./paths";
import { DashboardPayload } from "./types";

export interface ServerExportResult extends ExportArtifact {
  savedRelativePath: string | null;
}

export function generateAndOptionallySaveExport(
  payload: DashboardPayload,
  options: { format: "md" | "json"; saveToDisk?: boolean }
): ServerExportResult {
  const artifact = generateExportArtifact(payload, { format: options.format });

  let savedRelativePath: string | null = null;
  if (options.saveToDisk) {
    const { exportsDir } = getRepoPaths();
    fs.mkdirSync(exportsDir, { recursive: true });
    const fullPath = path.join(exportsDir, artifact.fileName);
    fs.writeFileSync(fullPath, artifact.content, "utf-8");
    savedRelativePath = `exports/${artifact.fileName}`;
  }

  return {
    ...artifact,
    savedRelativePath,
  };
}
