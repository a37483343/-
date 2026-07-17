import { describe, expect, it } from 'vitest';
import { DEFAULT_MULTI_ANGLE_STATE, multiAngleCameraFromState } from './multiAngleConfig';
import { buildMultiAnglePrompt } from './multiAnglePrompt';

describe('multi-angle prompt compiler', () => {
  it('encodes camera parameters, identity constraints, and supplemental requirements', () => {
    const state = {
      ...DEFAULT_MULTI_ANGLE_STATE,
      yaw: 45,
      pitch: 18,
      fieldOfView: 36,
      roll: 4,
      lensStyle: 'wide' as const,
      supplementalPrompt: 'Keep the background warm gray.',
    };
    const prompt = buildMultiAnglePrompt(state, multiAngleCameraFromState(state));

    expect(prompt).toContain('horizontal orbit 45 degrees');
    expect(prompt).toContain('vertical pitch 18 degrees');
    expect(prompt).toContain('field of view 36 degrees');
    expect(prompt).toContain('same subject identity');
    expect(prompt).toContain('same materials, colors');
    expect(prompt).toContain('visible logos, labels, typography');
    expect(prompt).toContain('Keep the background warm gray.');
    expect(prompt).toContain('Do not output a contact sheet');
  });

  it('does not claim disabled consistency constraints', () => {
    const state = {
      ...DEFAULT_MULTI_ANGLE_STATE,
      preserveSubject: false,
      preserveMaterials: false,
      preserveText: false,
    };
    const prompt = buildMultiAnglePrompt(state, multiAngleCameraFromState(state));

    expect(prompt).not.toContain('Preserve the same subject identity');
    expect(prompt).not.toContain('all visible logos');
  });
});
