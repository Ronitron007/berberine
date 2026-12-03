import React from "react";
import { TheGap } from "./TheGap";
import { ThePageRoute } from "./ThePageRoute";
import { ClientAndServer } from "./ClientAndServer";
import { RequestAndResponse } from "./RequestAndResponse";
import { Notification } from "./Notification";
import { Transports } from "./Transports";
import { Tools } from "./Tools";
import { Resources } from "./Resources";
import { TheRule } from "./TheRule";
import { TimeLimits } from "./TimeLimits";
import { ChangeLog } from "./ChangeLog";
import { Cursor } from "./Cursor";
import { Reset } from "./Reset";
import { TheByField } from "./TheByField";
import { Polling } from "./Polling";
import { HeldCall } from "./HeldCall";
import { AwaitInputs } from "./AwaitInputs";
import { CallRecord } from "./CallRecord";
import { TheExperiment } from "./TheExperiment";
import { SplitWake } from "./SplitWake";
import { TheFix } from "./TheFix";
import { McpOff } from "./McpOff";
import { Busy } from "./Busy";
import { SplitReload } from "./SplitReload";
import { RealRunSetup } from "./RealRunSetup";
import { SixCalls } from "./SixCalls";
import { TheTimeline } from "./TheTimeline";
import { ThreeRuns } from "./ThreeRuns";
import { SecondWait } from "./SecondWait";
import { WhatTheRunsShow } from "./WhatTheRunsShow";
import { Limits } from "./Limits";
import { NotProven } from "./NotProven";
import { Recap } from "./Recap";

/** One component per scene name of script.md, in the order of the narration. */
export const SCENES: Record<string, React.FC> = {
  the_gap: TheGap,
  the_page_route: ThePageRoute,
  client_and_server: ClientAndServer,
  request_and_response: RequestAndResponse,
  notification: Notification,
  transports: Transports,
  tools: Tools,
  resources: Resources,
  the_rule: TheRule,
  time_limits: TimeLimits,
  change_log: ChangeLog,
  cursor: Cursor,
  reset: Reset,
  the_by_field: TheByField,
  polling: Polling,
  held_call: HeldCall,
  await_inputs: AwaitInputs,
  call_record: CallRecord,
  the_experiment: TheExperiment,
  split_wake: SplitWake,
  the_fix: TheFix,
  mcp_off: McpOff,
  busy: Busy,
  split_reload: SplitReload,
  real_run_setup: RealRunSetup,
  six_calls: SixCalls,
  the_timeline: TheTimeline,
  three_runs: ThreeRuns,
  second_wait: SecondWait,
  what_the_runs_show: WhatTheRunsShow,
  limits: Limits,
  not_proven: NotProven,
  recap: Recap,
};

export const SCENE_ORDER: string[] = Object.keys(SCENES);
