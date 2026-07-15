import { useEffect, useMemo, useRef } from 'react';
import { DirectionalLight, Vector3 } from 'three';
import { KEY_LIGHT_PRESETS } from '../../lib/prompt';
import { useStore } from '../../state/store';

const rad = (d: number) => (d * Math.PI) / 180;
const KEY_DISTANCE = 7;

/**
 * Previews the key-light preset (libtv parity: 主光位) as a real directional
 * light. Presets are camera-relative ("camera-left 45°"), so the light is
 * placed around the active camera's axis and re-aims as the camera moves.
 */
export function KeyLight() {
  const keyLightKey = useStore((s) => s.scene.keyLightKey);
  const cam = useStore((s) => s.cameras.find((c) => c.id === s.activeCameraId));
  const lightRef = useRef<DirectionalLight>(null);

  const preset = KEY_LIGHT_PRESETS[keyLightKey];

  const position = useMemo(() => {
    if (!preset || !preset.phrase || !cam) return null;
    // horizontal target→camera direction, swung by azimuth (+ = camera-left)
    const back = new Vector3(cam.x - cam.tx, 0, cam.z - cam.tz);
    if (back.lengthSq() < 1e-6) back.set(0, 0, 1);
    back.normalize().applyAxisAngle(new Vector3(0, 1, 0), rad(preset.az));
    const el = rad(preset.el);
    return new Vector3(
      cam.tx + back.x * Math.cos(el) * KEY_DISTANCE,
      Math.max(cam.ty + Math.sin(el) * KEY_DISTANCE, 0.2),
      cam.tz + back.z * Math.cos(el) * KEY_DISTANCE,
    );
  }, [preset, cam]);

  // aim the light at the camera's subject point
  useEffect(() => {
    const light = lightRef.current;
    if (!light || !cam) return;
    light.target.position.set(cam.tx, cam.ty, cam.tz);
    light.target.updateMatrixWorld();
  }, [cam, position]);

  if (!position) return null;
  return (
    <directionalLight
      ref={lightRef}
      position={position}
      intensity={1.4}
      color="#ffe8c4"
      castShadow
    />
  );
}
