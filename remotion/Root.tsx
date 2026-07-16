import { Composition } from 'remotion';
import {
  CanvasEmotionalStoryVideo,
  EMOTIONAL_VIDEO_DURATION_IN_FRAMES,
  EMOTIONAL_VIDEO_FPS,
  EMOTIONAL_VIDEO_HEIGHT,
  EMOTIONAL_VIDEO_WIDTH,
} from './CanvasEmotionalStoryVideo';
import {
  CanvasInterviewVideo,
  VIDEO_DURATION_IN_FRAMES,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from './CanvasInterviewVideo';
import './styles.css';

export const RemotionRoot = () => {
  return (
    <>
      <Composition
        id="CanvasInterviewVideo"
        component={CanvasInterviewVideo}
        durationInFrames={VIDEO_DURATION_IN_FRAMES}
        fps={VIDEO_FPS}
        width={VIDEO_WIDTH}
        height={VIDEO_HEIGHT}
      />
      <Composition
        id="CanvasEmotionalStoryVideo"
        component={CanvasEmotionalStoryVideo}
        durationInFrames={EMOTIONAL_VIDEO_DURATION_IN_FRAMES}
        fps={EMOTIONAL_VIDEO_FPS}
        width={EMOTIONAL_VIDEO_WIDTH}
        height={EMOTIONAL_VIDEO_HEIGHT}
      />
    </>
  );
};
