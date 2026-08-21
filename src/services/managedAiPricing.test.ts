import { beforeEach, describe, expect, it } from 'vitest';
import {
  managedAiPointsForModel,
  replaceManagedAiPricingCatalog,
} from './managedAiPricing';

describe('managedAiPricing', () => {
  beforeEach(() => replaceManagedAiPricingCatalog([]));

  it('uses the launch price for the default platform text model', () => {
    expect(managedAiPointsForModel('platform-text-default')).toBe(5);
  });

  it('uses the current catalog price when the administrator changes it', () => {
    replaceManagedAiPricingCatalog([{
      model_id: 'platform-text-default',
      points_cost: 9,
    }]);

    expect(managedAiPointsForModel('platform-text-default')).toBe(9);
  });
});
