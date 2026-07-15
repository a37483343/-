import { useEffect, useState } from 'react';
import { BackSide, SRGBColorSpace, Texture, TextureLoader } from 'three';
import { useStore } from '../../state/store';

interface LoadedPanorama {
  url: string;
  tex: Texture;
}

/**
 * 720° equirect panorama as a sky dome (libtv parity: 全景图导入导演台 —
 * wraps the set in one consistent location so every camera angle stays
 * "on the same stage"). Renders inside both the workspace and the
 * camera preview via SceneContent.
 */
export function PanoramaDome() {
  const url = useStore((s) => s.scene.envPanorama);
  const [entry, setEntry] = useState<LoadedPanorama | null>(null);

  // The effect owns the texture it loads: cleanup disposes it whenever the
  // url changes away (including clear-to-'') or the component unmounts.
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let loaded: Texture | null = null;
    new TextureLoader().load(url, (t) => {
      if (cancelled) {
        t.dispose();
        return;
      }
      t.colorSpace = SRGBColorSpace;
      loaded = t;
      setEntry({ url, tex: t });
    });
    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [url]);

  // derive: only show the texture that matches the current url
  const texture = entry && entry.url === url ? entry.tex : null;
  if (!texture) return null;
  return (
    // scale -1 on X so the equirect image reads correctly from inside
    <mesh scale={[-1, 1, 1]}>
      <sphereGeometry args={[48, 48, 24]} />
      <meshBasicMaterial map={texture} side={BackSide} fog={false} toneMapped={false} />
    </mesh>
  );
}
