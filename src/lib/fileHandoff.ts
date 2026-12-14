/**
 * Ephemeral in-memory handoff store for passing a PDF File directly from:
 *  - Universal Drop-on-Home -> any tool
 *  - Any tool's ResultPanel ("Continue with...") -> next tool
 *
 * Stored purely in memory (never written to localStorage or network).
 */
let pendingHandoffFiles: File[] | null = null;
let pendingTargetToolId: string | null = null;

export function setPendingHandoff(files: File[], targetToolId: string): void {
  pendingHandoffFiles = files;
  pendingTargetToolId = targetToolId;
}

export function consumePendingHandoff(toolId?: string): File[] | null {
  if (!pendingHandoffFiles || pendingHandoffFiles.length === 0) {
    return null;
  }
  if (toolId && pendingTargetToolId && pendingTargetToolId !== toolId) {
    return null;
  }
  const files = pendingHandoffFiles;
  pendingHandoffFiles = null;
  pendingTargetToolId = null;
  return files;
}

export function peekPendingHandoff(): {files: File[]; targetToolId: string} | null {
  if (!pendingHandoffFiles || !pendingTargetToolId) return null;
  return {files: pendingHandoffFiles, targetToolId: pendingTargetToolId};
}
