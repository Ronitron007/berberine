// Scene the_by_field (script.md). Placeholder until its builder writes it.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";

const SCENE = "the_by_field";

export const TheByField: React.FC = () => (
  <Ground>
    <Audio src={staticFile(`audio/${SCENE}.wav`)} />
    <Outline lit="host" />
    <Title>{SCENE}</Title>
    <SourceTag>placeholder</SourceTag>
  </Ground>
);
