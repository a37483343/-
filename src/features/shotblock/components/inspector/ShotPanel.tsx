import { downloadDataUrl } from '../../lib/exporters';
import { useStore } from '../../state/store';
import { capturePreviewJpeg } from '../preview/previewGl';

const RECAPTURE_DELAY_MS = 280;

export function ShotPanel() {
  const shot = useStore((s) => s.shots.find((sh) => sh.id === s.selectedShotId));
  const updateShot = useStore((s) => s.updateShot);
  const removeShot = useStore((s) => s.removeShot);
  const updateCamera = useStore((s) => s.updateCamera);
  const setActiveCamera = useStore((s) => s.setActiveCamera);
  const cameras = useStore((s) => s.cameras);

  if (!shot) {
    return <p className="inspector-empty">在故事板中选择一个镜头进行编辑。</p>;
  }

  /** Restore the shot's camera pose, wait a frame, re-grab the preview. */
  const recapture = () => {
    const targetCam = cameras.find((c) => c.id === shot.cameraId) ?? cameras[0];
    if (!targetCam) return;
    const { x, y, z, tx, ty, tz, roll, focal, sensorId, aperture } = shot.camera;
    updateCamera(targetCam.id, { x, y, z, tx, ty, tz, roll, focal, sensorId, aperture });
    setActiveCamera(targetCam.id);
    setTimeout(() => {
      const dataUrl = capturePreviewJpeg(0.85);
      if (dataUrl) updateShot(shot.id, { thumbnail: dataUrl });
    }, RECAPTURE_DELAY_MS);
  };

  return (
    <>
      <div className="shot-panel-thumb">
        {shot.thumbnail ? <img src={shot.thumbnail} alt={`镜头 ${shot.code}`} /> : <div className="empty-thumb">无画面</div>}
        <span className="shot-code">{shot.code}</span>
        <span className="shot-size-badge">{shot.shotSize}</span>
      </div>
      <p className="lens-readout">
        {shot.camera.focal}mm · f/{shot.camera.aperture} · {shot.moveNote || shot.camera.movement} · {shot.aspectId}
      </p>

      <div className="field">
        <label htmlFor="shot-title">标题</label>
        <input id="shot-title" value={shot.title} onChange={(e) => updateShot(shot.id, { title: e.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="shot-dur">时长</label>
        <input
          id="shot-dur"
          type="range"
          min={0.5}
          max={20}
          step={0.5}
          value={shot.durationSec}
          onChange={(e) => updateShot(shot.id, { durationSec: Number(e.target.value) })}
        />
        <span className="field-value">{shot.durationSec}s</span>
      </div>
      <div className="field">
        <label htmlFor="shot-action">动作</label>
        <input
          id="shot-action"
          value={shot.action}
          placeholder="镜头中发生了什么…（英文进提示词）"
          onChange={(e) => updateShot(shot.id, { action: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor="shot-dialogue">台词</label>
        <input
          id="shot-dialogue"
          value={shot.dialogue}
          placeholder='"spoken line…"'
          onChange={(e) => updateShot(shot.id, { dialogue: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor="shot-notes">备注</label>
        <textarea
          id="shot-notes"
          rows={2}
          value={shot.notes}
          placeholder="制片备注…"
          onChange={(e) => updateShot(shot.id, { notes: e.target.value })}
        />
      </div>

      <div className="field-row" style={{ marginTop: 10 }}>
        <button className="btn" title="恢复该镜头的机位并从当前场景重新截取画面" onClick={recapture}>
          ◉ 重新截取
        </button>
        <button
          className="btn"
          disabled={!shot.thumbnail}
          onClick={() => downloadDataUrl(`shotblock-${shot.code}.jpg`, shot.thumbnail)}
        >
          ⤓ PNG
        </button>
        <button className="btn btn-danger" onClick={() => removeShot(shot.id)}>
          ✕ 删除
        </button>
      </div>
    </>
  );
}
