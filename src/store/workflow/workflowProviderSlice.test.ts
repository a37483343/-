import { afterEach, describe, expect, it } from 'vitest';
import { useWorkflowStore } from '../workflowStore';

const initialState = useWorkflowStore.getState();
const initialImageProviders = initialState.imageProviders;
const initialActiveImageProviderId = initialState.activeImageProviderId;

afterEach(() => {
  useWorkflowStore.setState({
    imageProviders: initialImageProviders,
    activeImageProviderId: initialActiveImageProviderId,
  });
});

describe('workflow image provider management', () => {
  it('adds and removes a custom image provider without removing the built-in providers', () => {
    const before = useWorkflowStore.getState().imageProviders.length;
    const id = useWorkflowStore.getState().addImageProvider('openai');
    const addedState = useWorkflowStore.getState();

    expect(addedState.imageProviders).toHaveLength(before + 1);
    expect(addedState.activeImageProviderId).toBe(id);
    expect(addedState.imageProviders.find((provider) => provider.id === id)).toMatchObject({
      type: 'openai',
      apiKey: '',
      status: 'idle',
    });

    expect(useWorkflowStore.getState().deleteImageProvider(id)).toBe(true);
    expect(useWorkflowStore.getState().imageProviders).toHaveLength(before);
    expect(useWorkflowStore.getState().imageProviders.some((provider) => provider.id === id)).toBe(false);
  });
});
