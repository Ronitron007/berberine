import React from "react";
import { Composition, Folder, Series } from "remotion";
import { SCENE_ORDER, SCENES } from "./scenes";
import { LAYOUT } from "./style";
import { sceneFrames } from "./timing";

const compositionId = (scene: string) => scene.replace(/_/g, "-");

const Full: React.FC = () => (
  <Series>
    {SCENE_ORDER.map((name) => {
      const Component = SCENES[name];
      return (
        <Series.Sequence key={name} name={name} durationInFrames={sceneFrames(name, LAYOUT.fps)}>
          <Component />
        </Series.Sequence>
      );
    })}
  </Series>
);

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Full" component={Full} durationInFrames={SCENE_ORDER.reduce((sum, n) => sum + sceneFrames(n, LAYOUT.fps), 0)} fps={LAYOUT.fps} width={LAYOUT.width} height={LAYOUT.height} />
    <Folder name="Scenes">
      {SCENE_ORDER.map((name) => (
        <Composition key={name} id={compositionId(name)} component={SCENES[name]} durationInFrames={sceneFrames(name, LAYOUT.fps)} fps={LAYOUT.fps} width={LAYOUT.width} height={LAYOUT.height} />
      ))}
    </Folder>
  </>
);
