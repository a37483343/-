interface ManagedAiPriceEntry {
  model_id: string;
  points_cost: number;
}

const launchFallbackPoints = new Map<string, number>([
  ['gpt-image-2', 50],
  ['nano-banana-pro', 60],
  ['nanobanana2', 30],
  // The catalog key is also the initial model used before the runtime catalog loads.
  ['platform-text-default', 5],
]);

let catalogPoints = new Map<string, number>();

function normalizedModelId(modelId: string | undefined) {
  return (modelId ?? '').trim().toLowerCase();
}

function baseResolutionModelId(modelId: string) {
  return modelId.replace(/-(?:2k|4k)$/i, '');
}

export function replaceManagedAiPricingCatalog(models: ManagedAiPriceEntry[]) {
  catalogPoints = new Map(models.map((model) => [
    normalizedModelId(model.model_id),
    Math.max(0, Math.trunc(model.points_cost)),
  ]));
}

export function managedAiPointsForModel(modelId: string | undefined) {
  const normalized = normalizedModelId(modelId);
  const baseModel = baseResolutionModelId(normalized);
  return catalogPoints.get(normalized)
    ?? catalogPoints.get(baseModel)
    ?? launchFallbackPoints.get(normalized)
    ?? launchFallbackPoints.get(baseModel);
}
