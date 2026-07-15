import { useEffect, useState } from 'react';
import { Group, Mesh } from 'three';
import { loadModel } from '../../lib/modelAssets';
import type { PropItem } from '../../lib/types';

interface ModelInstance {
  node: Group;
  natural: { w: number; h: number; d: number };
}

/**
 * Imported GLB prop (local asset library). Clones the cached parse per
 * instance (geometry/materials stay shared), scales the natural bounding
 * box into the prop's w/h/d, and falls back to a placeholder box while
 * loading or when the asset is missing from IndexedDB.
 */
export function ModelShape({ prop }: { prop: PropItem }) {
  const [instance, setInstance] = useState<ModelInstance | null>(null);
  const assetId = prop.assetId;

  useEffect(() => {
    if (!assetId) return;
    let cancelled = false;
    void loadModel(assetId).then((model) => {
      if (cancelled || !model) return;
      const node = model.scene.clone(true);
      node.traverse((o) => {
        if (o instanceof Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      setInstance({
        node,
        natural: {
          w: Math.max(model.size.x, 1e-3),
          h: Math.max(model.size.y, 1e-3),
          d: Math.max(model.size.z, 1e-3),
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, [assetId]);

  if (!instance) {
    // placeholder while loading / asset missing
    return (
      <mesh position={[0, prop.h / 2, 0]} castShadow>
        <boxGeometry args={[prop.w, prop.h, prop.d]} />
        <meshStandardMaterial color={prop.color} roughness={0.85} transparent opacity={0.45} wireframe />
      </mesh>
    );
  }

  const { node, natural } = instance;
  return (
    <group scale={[prop.w / natural.w, prop.h / natural.h, prop.d / natural.d]}>
      <primitive object={node} />
    </group>
  );
}
