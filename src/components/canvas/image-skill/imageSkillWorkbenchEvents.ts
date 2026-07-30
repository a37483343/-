const OPEN_IMAGE_SKILL_WORKBENCH_EVENT = 'canvas:open-image-skill-workbench';

interface OpenImageSkillWorkbenchDetail {
  nodeId: string;
}

export function requestImageSkillWorkbench(nodeId: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OpenImageSkillWorkbenchDetail>(
    OPEN_IMAGE_SKILL_WORKBENCH_EVENT,
    { detail: { nodeId } },
  ));
}

export function subscribeToImageSkillWorkbenchRequests(
  listener: (nodeId: string) => void,
) {
  if (typeof window === 'undefined') return () => undefined;

  const handleRequest = (event: Event) => {
    const nodeId = (event as CustomEvent<OpenImageSkillWorkbenchDetail>).detail?.nodeId;
    if (nodeId) listener(nodeId);
  };

  window.addEventListener(OPEN_IMAGE_SKILL_WORKBENCH_EVENT, handleRequest);
  return () => window.removeEventListener(OPEN_IMAGE_SKILL_WORKBENCH_EVENT, handleRequest);
}
