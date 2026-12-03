// Scene real_run_setup (script.md). Placeholder until its builder writes it.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";

const SCENE = "real_run_setup";

export const RealRunSetup: React.FC = () => (
  <Ground>
    <Audio src={staticFile(`audio/${SCENE}.wav`)} />
    <Outline lit="host" />
    <Title>{SCENE}</Title>
    <SourceTag>placeholder</SourceTag>
  </Ground>
);
