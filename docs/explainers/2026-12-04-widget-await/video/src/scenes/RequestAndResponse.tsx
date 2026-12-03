// Scene request_and_response (script.md). Placeholder until its builder writes it.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";

const SCENE = "request_and_response";

export const RequestAndResponse: React.FC = () => (
  <Ground>
    <Audio src={staticFile(`audio/${SCENE}.wav`)} />
    <Outline lit="host" />
    <Title>{SCENE}</Title>
    <SourceTag>placeholder</SourceTag>
  </Ground>
);
