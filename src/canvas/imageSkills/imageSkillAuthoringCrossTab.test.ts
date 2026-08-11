import { afterEach, describe, expect, it, vi } from 'vitest';

const indexedDbMemory = vi.hoisted(() => ({ value: undefined as unknown }));

vi.mock('./imageSkillAuthoringIndexedDb', () => ({
  readImageSkillAuthoringIndexedDbState: vi.fn(async () => indexedDbMemory.value),
  writeImageSkillAuthoringIndexedDbState: vi.fn(async (value: unknown) => {
    indexedDbMemory.value = structuredClone(value);
    return true;
  }),
}));

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  failWrites = false;
  maxValueLength = Number.POSITIVE_INFINITY;

  get length() {
    return this.values.size;
  }

  clear() {
    this.values.clear();
  }

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  key(index: number) {
    return Array.from(this.values.keys())[index] ?? null;
  }

  removeItem(key: string) {
    this.values.delete(key);
  }

  setItem(key: string, value: string) {
    if (this.failWrites || value.length > this.maxValueLength) {
      throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
    }
    this.values.set(key, value);
  }
}

class TestWindow extends EventTarget {
  constructor(readonly localStorage = new MemoryStorage()) {
    super();
  }
}

afterEach(() => {
  indexedDbMemory.value = undefined;
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('imageSkillAuthoringStore cross-tab sync', () => {
  it('restores the published snapshot after the page module reloads', async () => {
    const testWindow = new TestWindow();
    vi.stubGlobal('window', testWindow);
    vi.resetModules();
    const store = await import('./imageSkillAuthoringStore');
    const instruction = 'PERSISTED_LONG_SKILL_RULE;'.repeat(800);
    const record = store.createLocalImageSkill({
      title: '刷新后仍发布的 Skill',
      instruction,
    });

    expect(store.publishLocalImageSkill(record.id)?.published?.version).toBe(1);
    const rawState = testWindow.localStorage.getItem(store.IMAGE_SKILL_AUTHORING_STORAGE_KEY) ?? '';
    expect(JSON.parse(rawState)).toMatchObject({
      version: 2,
      records: [{ id: record.id, published: true }],
    });
    expect(rawState.match(/PERSISTED_LONG_SKILL_RULE;/g)).toHaveLength(800);

    vi.resetModules();
    const reloadedStore = await import('./imageSkillAuthoringStore');
    expect(reloadedStore.getLocalImageSkillRecords()).toHaveLength(1);
    expect(reloadedStore.getLocalImageSkillRecords()[0].published).toMatchObject({
      id: record.id,
      version: 1,
      title: '刷新后仍发布的 Skill',
    });
    expect(reloadedStore.getPublishedLocalImageSkills()).toHaveLength(1);
  });

  it('restores draft changes from a compact patch without changing the published snapshot', async () => {
    const testWindow = new TestWindow();
    vi.stubGlobal('window', testWindow);
    vi.resetModules();
    const store = await import('./imageSkillAuthoringStore');
    const record = store.createLocalImageSkill({ title: '已发布标题' });
    const publication = store.publishLocalImageSkill(record.id);
    expect(publication?.published).toBeDefined();
    if (!publication?.published) return;

    store.saveLocalImageSkillDraft(record.id, {
      ...publication.draft,
      title: '待发布新标题',
      coverAssetId: 'draft-cover-asset',
    });
    const rawState = JSON.parse(
      testWindow.localStorage.getItem(store.IMAGE_SKILL_AUTHORING_STORAGE_KEY) ?? '{}',
    );
    expect(rawState.records[0]).toMatchObject({
      published: true,
      publishedPatch: {
        title: '已发布标题',
        coverAssetId: null,
      },
    });

    vi.resetModules();
    const reloadedStore = await import('./imageSkillAuthoringStore');
    const reloadedRecord = reloadedStore.getLocalImageSkillRecords()[0];
    expect(reloadedRecord.draft).toMatchObject({
      title: '待发布新标题',
      coverAssetId: 'draft-cover-asset',
    });
    expect(reloadedRecord.published).toMatchObject({
      title: '已发布标题',
    });
    expect(reloadedRecord.published?.coverAssetId).toBeUndefined();
  });

  it('does not report a publication when browser persistence fails', async () => {
    const storage = new MemoryStorage();
    const testWindow = new TestWindow(storage);
    vi.stubGlobal('window', testWindow);
    vi.resetModules();
    const store = await import('./imageSkillAuthoringStore');
    const record = store.createLocalImageSkill({ title: '存储失败测试 Skill' });

    storage.failWrites = true;
    expect(store.publishLocalImageSkill(record.id)).toBeUndefined();
    expect(store.getLocalImageSkillRecords()[0].published).toBeUndefined();
    expect(store.getPublishedLocalImageSkills()).toHaveLength(0);

    storage.failWrites = false;
    vi.resetModules();
    const reloadedStore = await import('./imageSkillAuthoringStore');
    expect(reloadedStore.getLocalImageSkillRecords()[0].published).toBeUndefined();
  });

  it('publishes within a quota that only has room for one long Skill snapshot', async () => {
    const storage = new MemoryStorage();
    const testWindow = new TestWindow(storage);
    vi.stubGlobal('window', testWindow);
    vi.resetModules();
    const store = await import('./imageSkillAuthoringStore');
    const record = store.createLocalImageSkill({
      title: '紧凑发布测试 Skill',
      instruction: 'CAPACITY_BOUNDARY_RULE;'.repeat(1_500),
    });
    const draftLength = storage.getItem(store.IMAGE_SKILL_AUTHORING_STORAGE_KEY)?.length ?? 0;
    storage.maxValueLength = draftLength + 160;

    expect(store.publishLocalImageSkill(record.id)?.published).toBeDefined();
    const publishedLength = storage.getItem(store.IMAGE_SKILL_AUTHORING_STORAGE_KEY)?.length ?? 0;
    expect(publishedLength).toBeLessThanOrEqual(storage.maxValueLength);
  });

  it('falls back to IndexedDB when localStorage is full and restores the publication after reload', async () => {
    const storage = new MemoryStorage();
    const testWindow = new TestWindow(storage);
    vi.stubGlobal('window', testWindow);
    vi.resetModules();
    const store = await import('./imageSkillAuthoringStore');
    const record = store.createLocalImageSkill({
      title: '扩展存储回退 Skill',
      instruction: 'LONG_FALLBACK_RULE;'.repeat(1_500),
    });

    storage.failWrites = true;
    const saved = await store.saveLocalImageSkillDraftDurably(record.id, {
      ...record.draft,
      description: 'localStorage 满时仍需保存',
    });
    const publication = await store.publishLocalImageSkillDurably(record.id);

    expect(saved?.draft.description).toBe('localStorage 满时仍需保存');
    expect(publication?.published?.version).toBe(1);
    expect(store.isImageSkillAuthoringUsingIndexedDb()).toBe(true);
    expect(store.getPublishedLocalImageSkills()[0]?.title).toBe('扩展存储回退 Skill');

    vi.resetModules();
    const reloadedStore = await import('./imageSkillAuthoringStore');
    await reloadedStore.hydrateImageSkillAuthoringStore();
    expect(reloadedStore.getPublishedLocalImageSkills()[0]).toMatchObject({
      title: '扩展存储回退 Skill',
      version: 1,
      description: 'localStorage 满时仍需保存',
    });
  });

  it('creates and restores a new draft through IndexedDB when localStorage is full', async () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    const testWindow = new TestWindow(storage);
    vi.stubGlobal('window', testWindow);
    vi.resetModules();
    const store = await import('./imageSkillAuthoringStore');

    const record = await store.createLocalImageSkillDurably({
      title: '可靠创建 Skill',
      description: 'localStorage 满时仍然能够从加号创建。',
    });

    expect(store.isImageSkillAuthoringUsingIndexedDb()).toBe(true);
    expect(store.getLocalImageSkillRecords()[0]).toMatchObject({
      id: record.id,
      draft: {
        title: '可靠创建 Skill',
      },
    });

    vi.resetModules();
    const reloadedStore = await import('./imageSkillAuthoringStore');
    await reloadedStore.hydrateImageSkillAuthoringStore();
    expect(reloadedStore.getLocalImageSkillRecords()[0]).toMatchObject({
      id: record.id,
      draft: {
        title: '可靠创建 Skill',
        description: 'localStorage 满时仍然能够从加号创建。',
      },
    });
  });

  it('reloads a published cover asset when another tab updates localStorage', async () => {
    const testWindow = new TestWindow();
    vi.stubGlobal('window', testWindow);
    vi.resetModules();
    const store = await import('./imageSkillAuthoringStore');
    const listener = vi.fn();
    const unsubscribe = store.subscribeToImageSkillAuthoring(listener);
    const definition = {
      id: 'local-skill-cover-sync',
      version: 2,
      title: '实时封面 Skill',
      shortTitle: '实时封面',
      description: '验证发布后的封面能够跨标签页同步。',
      category: 'social',
      categoryLabel: '社媒',
      icon: 'cover',
      instruction: '生成一张带有清晰标题和主体视觉锚点的完整运营封面。',
      briefLabel: '画面要求',
      briefPlaceholder: '填写本次封面的具体要求。',
      defaultPlatform: 'xiaohongshu',
      defaultStylePreset: 'none',
      defaultAspectRatio: '3:4',
      defaultImageSize: '2K',
      defaultCount: 1,
      defaultOutput: 'image',
      referenceRecommended: true,
      coverAssetId: 'skill-cover-cross-tab',
    };
    testWindow.localStorage.setItem(store.IMAGE_SKILL_AUTHORING_STORAGE_KEY, JSON.stringify({
      version: 1,
      records: [{
        id: definition.id,
        draft: definition,
        published: definition,
        createdAt: 1,
        updatedAt: 2,
        publishedAt: 2,
      }],
    }));
    const event = new Event('storage') as StorageEvent;
    Object.defineProperty(event, 'key', {
      configurable: true,
      value: store.IMAGE_SKILL_AUTHORING_STORAGE_KEY,
    });
    testWindow.dispatchEvent(event);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getPublishedLocalImageSkills()).toHaveLength(1);
    expect(store.getPublishedLocalImageSkills()[0]).toMatchObject({
      id: definition.id,
      version: 2,
      coverAssetId: 'skill-cover-cross-tab',
    });
    unsubscribe();
  });

  it('refreshes a stale subscriber snapshot when the authoring view deletes a Skill', async () => {
    const testWindow = new TestWindow();
    vi.stubGlobal('window', testWindow);
    vi.resetModules();
    const store = await import('./imageSkillAuthoringStore');
    const record = store.createLocalImageSkill({ title: '待删除的同步 Skill' });
    expect(store.publishLocalImageSkill(record.id)?.published).toBeDefined();

    // Simulate the operations workbench having an older module snapshot.
    const listener = vi.fn();
    const unsubscribe = store.subscribeToImageSkillAuthoring(listener);
    testWindow.localStorage.setItem(store.IMAGE_SKILL_AUTHORING_STORAGE_KEY, JSON.stringify({
      version: 2,
      records: [],
    }));
    testWindow.dispatchEvent(new Event(store.IMAGE_SKILL_AUTHORING_EVENT));

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getPublishedLocalImageSkills()).toHaveLength(0);
    unsubscribe();
  });

  it('refreshes a stale snapshot when the operations view mounts after deletion', async () => {
    const testWindow = new TestWindow();
    vi.stubGlobal('window', testWindow);
    vi.resetModules();
    const store = await import('./imageSkillAuthoringStore');
    const record = store.createLocalImageSkill({ title: '离开运营页时删除的 Skill' });
    expect(store.publishLocalImageSkill(record.id)?.published).toBeDefined();

    // The authoring view deletes the record while no operations subscriber exists.
    testWindow.localStorage.setItem(store.IMAGE_SKILL_AUTHORING_STORAGE_KEY, JSON.stringify({
      version: 2,
      records: [],
    }));

    expect(store.getPublishedLocalImageSkills()).toHaveLength(0);
    const listener = vi.fn();
    const unsubscribe = store.subscribeToImageSkillAuthoring(listener);
    expect(store.getPublishedLocalImageSkills()).toHaveLength(0);
    unsubscribe();
  });
});
