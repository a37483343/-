export function codexCanvasAgentProjectId(projectId: string | undefined, nodeId: string) {
  return `canvas-agent-${projectId || 'default'}-${nodeId}`;
}
