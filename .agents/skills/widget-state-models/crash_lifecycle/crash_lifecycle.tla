--------------------------- MODULE crash_lifecycle ---------------------------
(***************************************************************************)
(* crash_lifecycle: the outermost state machine of berberine, synced at   *)
(* widget.crash_records (the fix of widget_fv.crash, safe_host.watchdog,     *)
(* safe_host.cleanup). Line refs before that unit are at c254b9df.          *)
(* host.hmr_guards (safe_host.hmr) added HostWork: agent rows load through  *)
(* the agent-row gate (berberine/widgets/src/gate.ts) after IsolationStart, *)
(* so RunWidget needs Started also at boot. The slot never spans an await.  *)
(* supervisor.replacement_restart added the update path: UpdatePrepare,     *)
(* UpdateStop (main disarms the supervisor, then stops the Host on purpose), *)
(* and UpdateInstallFails (main starts the replacement Host itself). Its code *)
(* refs name functions, not lines.                                          *)
(* Host process + crash.json/provisional.json + quarantine.json + the       *)
(* watchdog thread + the Electron-main supervisor (HostCrashPolicy).        *)
(* Code refs (path, function):                                              *)
(*   SUP  = apps/desktop/src/berberine-supervisor.ts                      *)
(*   POL  = apps/desktop/src/berberine-crash-policy.ts                    *)
(*   ISO  = berberine/widgets/src/isolation.ts                            *)
(*   WD   = berberine/widgets/src/watchdog.ts                             *)
(*   WDW  = berberine/widgets/src/watchdog-worker.ts                      *)
(*   IDX  = berberine/widgets/src/index.ts                                *)
(*   HP   = apps/desktop/src/host-process.ts                                *)
(*   SPEC = docs/specs/widget-phase2.md, docs/specs/safe-host.md            *)
(*   PB   = apps/cli/src/profile-boot.ts (the fail-loud release)            *)
(* Time is abstract ticks. One watchdog poll step = a quarter threshold.    *)
(***************************************************************************)
EXTENDS Integers, FiniteSets

CONSTANTS
  Agents,     \* agent widget rows, e.g. {"a1","a2"}
  Sample,     \* the built-in row berberine-widget-sample
  MaxHosts,   \* bound on host pids (one pid per spawned host, pids never reused)
  MaxLaunch,  \* bound on app launches (the user starts the app again after a dialog)
  MaxHash,    \* bound on package-hash versions per agent widget
  T,          \* watchdog threshold with a widget in the slot, in poll steps (WD WATCHDOG_THRESHOLD_MS)
  TIdle,      \* watchdog threshold with slot 0, in poll steps (WD IDLE_THRESHOLD_MS, safe_host.watchdog)
  Q,          \* provisional point, in poll steps (WDW:166 thresholdMs / 4)
  WIN,        \* crash window, in ticks (POL:12 CRASH_WINDOW_MS)
  Mutant      \* "none", or one broken variant of the code (see `Mutants` below)

Widgets == Agents \cup {Sample}
None == "none"   \* no widget row: record row null, empty slot, host code
HostCode == "host"   \* safe_host.hmr: host code that is not widget code holds the main thread
\* Sentinels with the same fields as the real values, so TLC compares like with like.
NoRec == [kind |-> "nil", pid |-> 0, row |-> None, hash |-> -1, trueHash |-> -1,
          applied |-> TRUE, death |-> "none", running |-> None]
NoQ == [kind |-> "nil", hash |-> -1, trueHash |-> -1, src |-> "none", pid |-> 0,
        death |-> "none", running |-> None]
NoHost == [kind |-> "nil", pid |-> 0, phase |-> "none", safe |-> FALSE, death |-> "none", running |-> None]
Backoff == <<1, 2, 3>>  \* POL:10 BACKOFF_MS 500, 2000, 8000 ms, as ticks (order kept)
Min(a, b) == IF a < b THEN a ELSE b

VARIABLES
  sup,        \* Electron main: "run" | "fatal" (DSH fatal dialog) | "gaveUp"
  armed,      \* SUP:111 a Host was ready in this app launch
  safeMode,   \* SUP:110
  timer,      \* SUP:112 restart timer: ticks left, or -1 for none
  policy,     \* POL:28 times, as ages in ticks
  launches,   \* app launches so far
  host,       \* [pid, phase: spawned|booting|ready|dead, safe, ghost death and running]
  nextPid,
  run,        \* ghost: whose code the main thread runs (None = host code or idle)
  slot,       \* WD:43 the running-widget slot (set only inside runAs/inSlot)
  beat,       \* WD:123 the main thread bumped the heartbeat since the last poll
  stall,      \* WDW:165 poll steps since the last beat
  provAt,     \* WDW:143 provisionalAt !== undefined
  registered, \* ISO:381 track(): agent rows whose package folder the Host knows
  loaded,     \* per row: "absent" | "live" | "held" (quarantined) | "off" (safe mode)
  crash,      \* $DSH_HOME/berberine/crash.json (+ ghost death/running of its Host)
  prov,       \* $DSH_HOME/berberine/provisional.json (+ ghost death/running)
  quar,       \* $DSH_HOME/berberine/quarantine.json, per row
  hash,       \* current package-hash version of each row's files
  unbl,       \* ghost: ages of the crashes the supervisor decided were unblamed
  lastCount,  \* ghost: |unbl| at the last decision
  last,       \* ghost: the last decision of supervisor.failed()
  ghostQ,     \* ghost: per row, the true files version at its last quarantine (-1 none)
  upd         \* main.ts: the update of this launch: "no" | "prep" (preparation) | "install" (the installer owns the quit)
              \* | "replace" (the replacement Host boots) | "replaced" (it was ready) | "failed" (it died before ready)

vars == <<sup, armed, safeMode, timer, policy, launches, host, nextPid, run, slot,
          beat, stall, provAt, registered, loaded, crash, prov, quar, hash, unbl,
          lastCount, last, ghostQ, upd>>
mainVars == <<run, slot, beat, stall, provAt, registered, loaded>>
supVars == <<sup, armed, safeMode, timer, policy, launches, unbl, lastCount, last, upd>>

Alive == host.phase \in {"spawned", "booting", "ready"}
Started == host.phase \in {"booting", "ready"}  \* the isolation ran (ISO:205)

\* A record as ISO claim (claimer) and WDW recordOf (watchdog) write it.
\* widget_fv.crash: the root comes from the Loader row when its code starts
\* (ISO noteRow, rowRoot), so a blamed record always has the hash, also before
\* track(). Before the fix, hash was -1 unless the row had registered.
Record(row) == [kind |-> "rec", pid |-> host.pid, row |-> row,
                hash |-> IF row # None /\ (Mutant # "no_row_root" \/ row \in registered \/ row = Sample) THEN hash[row] ELSE -1,
                trueHash |-> IF row = None THEN -1 ELSE hash[row],
                applied |-> FALSE, death |-> "alive", running |-> None]
QEntry(r, src) == [kind |-> "q", hash |-> r.hash, trueHash |-> r.trueHash, src |-> src,
                   pid |-> r.pid, death |-> r.death, running |-> r.running]
NoDecision == [blamed |-> FALSE, src |-> "none", pid |-> 0, srcPid |-> 0, death |-> "none", added |-> FALSE]

NewHost(p, safe) ==
  /\ host' = [kind |-> "host", pid |-> p, phase |-> "spawned", safe |-> safe, death |-> "alive", running |-> None]
  /\ nextPid' = p + 1
  /\ run' = None /\ slot' = None /\ beat' = FALSE /\ stall' = 0 /\ provAt' = FALSE
  /\ registered' = {}
  /\ loaded' = [w \in Widgets |-> "absent"]

Init ==
  /\ sup = "run" /\ armed = FALSE /\ safeMode = FALSE /\ timer = -1 /\ policy = {}
  /\ launches = 1
  /\ host = [kind |-> "host", pid |-> 1, phase |-> "spawned", safe |-> FALSE, death |-> "alive", running |-> None]
  /\ nextPid = 2
  /\ run = None /\ slot = None /\ beat = FALSE /\ stall = 0 /\ provAt = FALSE
  /\ registered = {} /\ loaded = [w \in Widgets |-> "absent"]
  /\ crash = NoRec /\ prov = NoRec /\ quar = [w \in Widgets |-> NoQ]
  /\ hash = [w \in Widgets |-> 0]
  /\ unbl = {} /\ lastCount = 0 /\ last = NoDecision
  /\ ghostQ = [w \in Widgets |-> -1]
  /\ upd = "no"

(***************************************************************************)
(* Host boot: the widgets runtime row creates the isolation (ISO:205-253).   *)
(***************************************************************************)
IsolationStart ==
  /\ host.phase = "spawned"
  /\ LET c == crash
         applyC == c # NoRec /\ ~c.applied                                \* ISO:223-224
         q1 == IF applyC /\ c.row # None /\ Mutant # "no_quarantine" THEN [quar EXCEPT ![c.row] = QEntry(c, "crash")] ELSE quar
         c1 == IF applyC THEN [c EXCEPT !.applied = TRUE] ELSE c          \* ISO:221
         p == prov
         applyP == p # NoRec /\ ~p.applied /\ p.pid # host.pid           \* ISO:230-231
         sameHost == c # NoRec /\ c.pid = p.pid                           \* ISO:232
         q2 == IF applyP /\ ~sameHost /\ p.row # None THEN [q1 EXCEPT ![p.row] = QEntry(p, "prov")] ELSE q1
         p1 == IF applyP THEN [p EXCEPT !.applied = TRUE] ELSE p          \* ISO:221,232
         \* ISO:240-245 held(): files with a changed hash run, only when root and hash are known
         lifted(w) == q2[w] # NoQ /\ q2[w].hash # -1 /\ q2[w].hash # hash[w]
         \* ISO:296-301 a held row loads as failed; IDX:1216 safe mode turns agent rows off
         status(w) == IF q2[w] # NoQ /\ ~lifted(w) THEN "held"
                      ELSE IF host.safe /\ w \in Agents THEN "off" ELSE "live"
         \* ISO:248-253, ISO:302-322 lift(): the item goes only when the other files load with success.
         \* A safe-mode refusal throws, so the item stays (widget_fv.install).
         q3 == [w \in Widgets |-> IF lifted(w) /\ status(w) = "live" THEN NoQ ELSE q2[w]]
         newQ(w) == IF applyP /\ ~sameHost /\ p.row = w THEN p.trueHash
                    ELSE IF applyC /\ c.row = w THEN c.trueHash
                    ELSE ghostQ[w]
     IN /\ crash' = c1 /\ prov' = p1 /\ quar' = q3
        /\ loaded' = [w \in Widgets |-> status(w)]
        /\ ghostQ' = [w \in Widgets |-> newQ(w)]
  /\ host' = [host EXCEPT !.phase = "booting"]
  /\ UNCHANGED <<supVars, nextPid, run, slot, beat, stall, provAt, registered, hash>>

\* The Host sends 'ready'; Electron main calls supervisor.ready() (SUP:142, main.ts:630).
HostReady ==
  /\ host.phase = "booting" /\ run = None
  /\ host' = [host EXCEPT !.phase = "ready"]
  /\ armed' = TRUE
  /\ upd' = IF upd = "replace" THEN "replaced" ELSE upd
  /\ UNCHANGED <<sup, safeMode, timer, policy, launches, unbl, lastCount, last, nextPid, mainVars,
                 crash, prov, quar, hash, ghostQ>>

OwnProv == prov # NoRec /\ prov.pid = host.pid /\ ~prov.applied
\* safe_host.watchdog: the stall limit is T with a widget in the slot, and TIdle with slot 0.
Limit == IF slot # None THEN T ELSE TIdle

(***************************************************************************)
(* Main thread.                                                            *)
(***************************************************************************)
\* Widget code starts: inside runAs (slot set: ISO:113, WD:40-48) or as an async
\* continuation that keeps the blame store but not the slot (WD:11-12).
RunWidget(w, slotted) ==
  /\ Started /\ run = None /\ loaded[w] = "live"
  /\ run' = w /\ slot' = IF slotted THEN w ELSE None
  /\ UNCHANGED <<supVars, host, nextPid, beat, stall, provAt, registered, loaded,
                 crash, prov, quar, hash, ghostQ>>

\* safe_host.hmr: host code runs, for example a host plugin that stalls the loop, while an agent row
\* waits for an await (an import with a top-level await, or an async disposer). The slot holds only
\* the synchronous code of a row (ISO runAs, WD inSlot), so it is empty here. The mutant
\* slot_spans_awaits keeps the waiting agent row in the slot across the await, as enterSlot did at 5a47dd3d.
HostWork(w) ==
  /\ Started /\ run = None /\ loaded[w] = "live"
  /\ run' = HostCode
  /\ slot' = IF Mutant = "slot_spans_awaits" THEN w ELSE None
  /\ UNCHANGED <<supVars, host, nextPid, beat, stall, provAt, registered, loaded,
                 crash, prov, quar, hash, ghostQ>>

\* The agent widget registers a slug: track() gives the Host its package folder (ISO:381-387).
Register(w) ==
  /\ Started /\ run = w /\ w \notin registered
  /\ registered' = registered \cup {w}
  /\ UNCHANGED <<supVars, host, nextPid, run, slot, beat, stall, provAt, loaded,
                 crash, prov, quar, hash, ghostQ>>

\* The widget code returns (WD inSlot finally). The next code can run before the beat timer.
\* widget_fv.crash: the main thread removes the provisional record of the call at once
\* (WD inSlot, CALLS_SLOT and PROVISIONAL_SLOT; WDW writeProvisional rechecks the count).
FinishWidget ==
  /\ Started /\ run # None
  /\ run' = None /\ slot' = None
  /\ prov' = IF provAt /\ OwnProv /\ Mutant \notin {"prov_outlives_call", "keep_prov"} THEN NoRec ELSE prov
  /\ provAt' = (provAt /\ Mutant \in {"prov_outlives_call", "keep_prov"})
  /\ UNCHANGED <<supVars, host, nextPid, beat, stall, registered, loaded,
                 crash, quar, hash, ghostQ>>

\* WD:123 the heartbeat timer runs (only when the main thread is free).
Beat ==
  /\ Started /\ run = None /\ ~beat
  /\ beat' = TRUE
  /\ UNCHANGED <<supVars, host, nextPid, run, slot, stall, provAt, registered, loaded,
                 crash, prov, quar, hash, ghostQ>>

(***************************************************************************)
(* Watchdog thread (WDW:145-200).                                          *)
(***************************************************************************)

\* WDW:150-157: the heartbeat came back; remove our provisional record (WDW:125-130).
PollBeat ==
  /\ Started /\ beat
  /\ beat' = FALSE /\ stall' = 0 /\ provAt' = FALSE
  /\ prov' = IF provAt /\ OwnProv /\ Mutant # "keep_prov" THEN NoRec ELSE prov
  /\ UNCHANGED <<supVars, host, nextPid, run, slot, registered, loaded, crash, quar, hash, ghostQ>>

\* WDW poll loop: no beat while code runs. At Q steps, a provisional record that
\* names the slot only, and only when the slot holds a widget. (An idle main thread beats within a step.)
PollStall ==
  /\ Started /\ ~beat /\ run # None /\ stall + 1 < Limit
  /\ stall' = stall + 1
  /\ IF stall + 1 >= Q /\ ~provAt /\ slot # None
       THEN prov' = Record(slot) /\ provAt' = TRUE
       ELSE UNCHANGED <<prov, provAt>>
  /\ UNCHANGED <<supVars, host, nextPid, run, slot, beat, registered, loaded, crash, quar, hash, ghostQ>>

\* WDW: this thread did not run for 1 s (sleep, SIGSTOP):
\* the stall clock starts again. provisionalAt stays.
Suspend ==
  /\ Started /\ ~beat /\ stall > 0
  /\ stall' = 0
  /\ UNCHANGED <<supVars, host, nextPid, run, slot, beat, provAt, registered, loaded,
                 crash, prov, quar, hash, ghostQ>>

(***************************************************************************)
(* Host deaths. Ghost: each record of the dying Host learns how it died.    *)
(***************************************************************************)
Mark(r, kind) == IF r # NoRec /\ r.pid = host.pid THEN [r EXCEPT !.death = kind, !.running = run] ELSE r
Die(kind) ==
  /\ host' = [host EXCEPT !.phase = "dead", !.death = kind, !.running = run]
  /\ run' = None /\ slot' = None /\ beat' = FALSE /\ stall' = 0 /\ provAt' = FALSE

\* WDW: the stall reaches its limit: crash record by the slot (no widget at slot 0),
\* remove the provisional record, SIGKILL. This is the desktop app: under Electron the
\* native stack module has no build, so slot 0 waits TIdle (safe_host.watchdog).
WatchdogKill ==
  /\ Started /\ ~beat /\ run # None /\ stall + 1 >= Limit
  /\ crash' = Mark(Record(slot), "wdkill")
  /\ prov' = IF ~provAt /\ slot # None THEN NoRec   \* written and removed in this poll
             ELSE IF provAt /\ OwnProv THEN NoRec ELSE prov
  /\ Die("wdkill")
  /\ UNCHANGED <<supVars, nextPid, registered, loaded, quar, hash, ghostQ>>

\* ISO claim: uncaught exception or unhandled rejection; the store names the row
\* whose code runs (sync or async); crash.json. safe_host.cleanup: then the plugin
\* dispose (PB) and exit(1), or SIGKILL by the watchdog thread after 3 s
\* ("dispkill"). The watchdog writes no stall record over the claim (CRASH_SLOT),
\* so both ends leave the same record, and one exit gives one HostFails.
Throw(how) ==
  /\ Started
  /\ crash' = Mark(Record(IF run = HostCode THEN None ELSE run), how)
  /\ prov' = Mark(prov, how)
  /\ Die(how)
  /\ UNCHANGED <<supVars, nextPid, registered, loaded, quar, hash, ghostQ>>

\* V8 out-of-memory or fatal error: SIGABRT/SIGTRAP/SIGILL or code 134. No JS runs.
Abort ==
  /\ Alive
  /\ crash' = Mark(crash, "abort") /\ prov' = Mark(prov, "abort")
  /\ Die("abort")
  /\ UNCHANGED <<supVars, nextPid, registered, loaded, quar, hash, ghostQ>>

\* Another end with no record: SIGKILL by the OS or the user, or a plain exit code.
OtherExit ==
  /\ Alive
  /\ crash' = Mark(crash, "kill") /\ prov' = Mark(prov, "kill")
  /\ Die("kill")
  /\ UNCHANGED <<supVars, nextPid, registered, loaded, quar, hash, ghostQ>>

\* Boot fails: main() rejects and sends IPC 'fatal' first (apps/desktop-host/src/index.ts);
\* widget_fv.crash: that failure carries the hostPid (HP fail), with no code or signal.
BootFail ==
  /\ host.phase \in {"spawned", "booting"} /\ run = None
  /\ crash' = Mark(crash, "bootfail") /\ prov' = Mark(prov, "bootfail")
  /\ Die("bootfail")
  /\ UNCHANGED <<supVars, nextPid, registered, loaded, quar, hash, ghostQ>>

(***************************************************************************)
(* Electron main: supervisor.failed() (SUP:152-184) with HostCrashPolicy.   *)
(***************************************************************************)
HostFails ==
  /\ host.phase = "dead"
  /\ LET pid == host.pid                                                   \* SUP hostPidOf, HP fail
         aborted == host.death = "abort"                                  \* SUP:71-79
         own == pid # 0 /\ crash # NoRec /\ (crash.pid = pid \/ Mutant = "no_pid_check")   \* SUP:93
         crow == IF own /\ crash.row # None /\ ~crash.applied THEN crash.row ELSE None   \* SUP:58-63
         prow == IF ~own /\ pid # 0 /\ prov # NoRec /\ (prov.pid = pid \/ Mutant = "no_pid_check") /\ ~prov.applied /\ prov.row # None
                 THEN prov.row ELSE None                                  \* SUP:95
         discard == prow # None /\ ~aborted                               \* SUP:96
         row == IF own THEN crow ELSE IF discard THEN None ELSE prow
         times == IF row = None \/ Mutant = "no_blame_skip" THEN policy \cup {0} ELSE policy   \* POL:40-41
         n == Cardinality(times)
         u1 == IF row = None THEN unbl \cup {0} ELSE unbl
         dec == [blamed |-> row # None,
                 src |-> IF row = None THEN "none" ELSE IF own THEN "crash" ELSE "prov",
                 pid |-> pid,
                 srcPid |-> IF row = None THEN 0 ELSE IF own THEN crash.pid ELSE prov.pid,
                 death |-> host.death,
                 added |-> times # policy]
     IN IF ~armed
          THEN \* SUP failed: not armed -> DSH fatal dialog (main.ts); widget_fv.crash: the
               \* provisional record of an exit that is not an abort is discarded first
               /\ sup' = "fatal" /\ host' = NoHost
               /\ prov' = IF discard /\ Mutant # "keep_prov_unarmed" THEN NoRec ELSE prov
               /\ UNCHANGED <<armed, safeMode, timer, policy, launches, unbl, lastCount, last>>
          ELSE /\ prov' = IF discard THEN NoRec ELSE prov                 \* SUP:36-44,159
               /\ policy' = times /\ unbl' = u1 /\ lastCount' = Cardinality(u1) /\ last' = dec
               /\ host' = NoHost
               /\ IF n >= (IF Mutant = "give_up_late" THEN 5 ELSE 4)     \* POL:43 GIVE_UP_AFTER
                    THEN sup' = "gaveUp" /\ timer' = (IF Mutant = "no_dispose" THEN 1 ELSE -1) /\ UNCHANGED safeMode   \* SUP:161-164,187-192
                    ELSE \* main.ts restoreHost: recovery.catch shows the fatal dialog for a replacement that never was ready
                         /\ sup' = IF upd = "replace" THEN "fatal" ELSE sup
                         /\ safeMode' = (IF Mutant = "safe_off_by_one" THEN n > 2 ELSE n >= 2)   \* POL:48 SAFE_MODE_AFTER
                         /\ timer' = IF row = None THEN Backoff[Min(n, 3)] ELSE Backoff[1]  \* POL:47
               /\ UNCHANGED <<armed, launches>>
  /\ upd' = IF upd = "replace" THEN "failed" ELSE upd   \* the replacement died before ready
  /\ UNCHANGED <<nextPid, mainVars, crash, quar, hash, ghostQ>>

AgeBy(S, d) == {a + d : a \in {x \in S : x + d < WIN}}

\* A ready Host runs quietly for a full window: each crash ages out (POL:40).
LongQuiet ==
  /\ host.phase = "ready" /\ run = None /\ ~provAt /\ (policy # {} \/ unbl # {})
  /\ policy' = {} /\ unbl' = {}
  /\ UNCHANGED <<sup, armed, safeMode, timer, launches, lastCount, last, host, nextPid, mainVars,
                 crash, prov, quar, hash, ghostQ, upd>>

\* SUP:170-182 the timer fires after its delay (the crashes age by it): start a
\* new Host with the safe-mode env (main.ts:549).
Restart ==
  /\ sup = "run" /\ host = NoHost /\ timer > 0 /\ nextPid <= MaxHosts
  /\ NewHost(nextPid, safeMode)
  /\ timer' = -1 /\ policy' = AgeBy(policy, timer) /\ unbl' = AgeBy(unbl, timer)
  /\ UNCHANGED <<sup, armed, safeMode, launches, lastCount, last,
                 crash, prov, quar, hash, ghostQ, upd>>

\* main.ts, the prepare callback of DesktopUpdateCoordinator (supervisor.replacement_restart): it needs a
\* ready Host (backend.host), then it awaits the dialog, the update lock, and the close of the platform
\* view. In that time the Host can die, and the supervisor can schedule or run a restart. One update for
\* each app launch keeps the model small. The model has no update while the fatal dialog shows.
UpdatePrepare ==
  /\ sup = "run" /\ upd = "no" /\ host.phase = "ready"
  /\ upd' = "prep"
  /\ UNCHANGED <<sup, armed, safeMode, timer, policy, launches, unbl, lastCount, last, host, nextPid, mainVars,
                 crash, prov, quar, hash, ghostQ>>

\* main.ts, the prepare callback: supervisor.disarm() (SUP disarm), then backend.stop() in the same
\* synchronous block. disarm drops a waiting restart. The stop cancels the backend attempt, so an exit of
\* the stopped Host, also one that Electron main did not see yet, is no failure: no HostFails. The step
\* ends when the Host exited; then the installer owns the quit. The model has no stop while widget code
\* runs. It also leaves out a Host that died before the stop, when Electron main sees the exit only after
\* the stop begins: HP fail skips onFailure while the Host stops, so the supervisor does not discard its
\* provisional record, and the replacement Host can quarantine a widget after a kill. That path breaks
\* ProvisionalOnlyOnAbort; it is older than the fix (open finding supervisor.stop_unseen_exit).
\* Mutants: no_disarm is the code before supervisor.replacement_restart; disarm_keeps_timer.
UpdateStop ==
  /\ sup = "run" /\ upd = "prep" /\ host.phase # "dead" /\ run = None /\ ~provAt
  /\ armed' = IF Mutant = "no_disarm" THEN armed ELSE FALSE
  /\ timer' = IF Mutant \in {"no_disarm", "disarm_keeps_timer"} THEN timer ELSE -1
  /\ host' = NoHost
  /\ beat' = FALSE /\ stall' = 0
  /\ upd' = "install"
  /\ UNCHANGED <<sup, safeMode, policy, launches, unbl, lastCount, last, nextPid, run, slot, provAt,
                 registered, loaded, crash, prov, quar, hash, ghostQ>>

\* main.ts publishUpdate, the restoreHost branch: the install failed. Electron main starts the replacement
\* Host itself, with the safe-mode env of the supervisor. The supervisor is disarmed since UpdateStop, so
\* it owns the replacement only after HostReady. A successful install quits the app: an end state (Done).
UpdateInstallFails ==
  /\ sup = "run" /\ upd = "install" /\ host = NoHost /\ nextPid <= MaxHosts
  /\ NewHost(nextPid, safeMode)
  /\ upd' = "replace"
  /\ UNCHANGED <<sup, armed, safeMode, timer, policy, launches, unbl, lastCount, last,
                 crash, prov, quar, hash, ghostQ>>

\* The user starts the app again after a dialog. Files under $DSH_HOME stay.
Relaunch ==
  /\ sup \in {"fatal", "gaveUp"} /\ host = NoHost /\ launches < MaxLaunch /\ nextPid <= MaxHosts
  /\ NewHost(nextPid, FALSE)
  /\ sup' = "run" /\ armed' = FALSE /\ safeMode' = FALSE /\ timer' = -1 /\ policy' = {}
  /\ launches' = launches + 1 /\ unbl' = {} /\ lastCount' = 0 /\ last' = NoDecision
  /\ upd' = "no"
  /\ UNCHANGED <<crash, prov, quar, hash, ghostQ>>

\* A new version of an agent widget's files is installed while no Host runs.
ChangeHash(w) ==
  /\ ~Alive /\ hash[w] < MaxHash
  /\ hash' = [hash EXCEPT ![w] = hash[w] + 1]
  /\ UNCHANGED <<supVars, host, nextPid, mainVars, crash, prov, quar, ghostQ>>

\* End states of the bounded model.
Done ==
  /\ host = NoHost
  /\ \/ sup = "run" /\ timer > 0 /\ nextPid > MaxHosts
     \/ sup \in {"fatal", "gaveUp"} /\ (launches >= MaxLaunch \/ nextPid > MaxHosts)
     \/ sup = "run" /\ upd = "install"   \* the install succeeds: the installer quits the app
  /\ UNCHANGED vars

Next ==
  \/ IsolationStart \/ HostReady
  \/ \E w \in Agents, s \in BOOLEAN : RunWidget(w, s)
  \/ RunWidget(Sample, TRUE)
  \/ \E w \in Agents : HostWork(w)
  \/ \E w \in Agents : Register(w)
  \/ FinishWidget \/ Beat
  \/ PollBeat \/ PollStall \/ WatchdogKill \/ Suspend
  \/ \E k \in {"exit1", "dispkill"} : Throw(k)
  \/ Abort \/ OtherExit \/ BootFail
  \/ HostFails \/ LongQuiet \/ Restart \/ Relaunch
  \/ UpdatePrepare \/ UpdateStop \/ UpdateInstallFails
  \/ \E w \in Agents : ChangeHash(w)
  \/ Done

Spec == Init /\ [][Next]_vars

(***************************************************************************)
(* Mutants. Each value of Mutant breaks the code like one code mistake, and *)
(* its config in cfg/mut/ must break one rule:                              *)
(*   no_blame_skip    a blamed crash counts       -> BlamedCrashNeverCounts *)
(*   safe_off_by_one  safe mode after 3, not 2    -> SafeModeAfterTwo       *)
(*   give_up_late     give up after 5, not 4      -> GiveUpAtFour           *)
(*   no_dispose       restart timer after give-up -> NoRestartAfterGiveUp   *)
(*   no_quarantine    the crash record is ignored -> QuarantinedNeverRuns   *)
(*   no_pid_check     no pid match in the blame   -> RecordOnlyBlamesItsHost*)
(*   keep_prov        the beat and the return keep the provisional record   *)
(*                                                -> ProvisionalGoneAfterBeat *)
(* The mutants of widget.crash_records are the code before that unit:       *)
(*   no_row_root      root only from track()      -> HashChangeLifts        *)
(*   prov_outlives_call  the return keeps it      -> InnocentNeverQuarantined *)
(*   keep_prov_unarmed   no discard before ready  -> ProvisionalOnlyOnAbort *)
(* The mutant of host.hmr_guards is the code at 5a47dd3d:                   *)
(*   slot_spans_awaits   the slot stays across an await of an agent row     *)
(*                                                -> InnocentNeverQuarantined *)
(* The mutants of supervisor.replacement_restart (UpdateStop):             *)
(*   no_disarm           the code before its fix  -> ReplacementFailsLoudly *)
(*   disarm_keeps_timer  disarm keeps a waiting restart                     *)
(*                                                -> NoHostWhileInstalling  *)
(***************************************************************************)

(***************************************************************************)
(* Rules.                                                                   *)
(***************************************************************************)
\* BlamedCrashNeverCounts (SPEC:36; SUP:4,156; POL:3-4,35-36): a blamed crash never counts.
BlamedCrashNeverCounts == last.blamed => ~last.added

\* SafeModeAfterTwo (SPEC:40; POL:13-14): 2 unblamed crashes in the window start safe mode,
\* and the next Host starts in that mode (main.ts:549, IDX:707).
SafeModeAfterTwo ==
  /\ (sup = "run" /\ last # NoDecision) => (safeMode <=> lastCount >= 2)
  /\ (Alive /\ sup = "run") => (host.safe <=> safeMode)
\* GiveUpAtFour (SPEC:40; POL:15-16): 4 unblamed crashes in the window give up.
GiveUpAtFour == (lastCount >= 4) <=> (sup = "gaveUp")
\* NoRestartAfterGiveUp (SUP:186-192): the supervisor never restarts the Host after the give-up.
NoRestartAfterGiveUp == sup = "gaveUp" => (host = NoHost /\ timer = -1)

\* QuarantinedNeverRuns (SPEC:36-38; ISO:8-12): a quarantined agent widget never runs until its hash changes.
QuarantinedNeverRuns ==
  \A w \in Agents : (run = w \/ loaded[w] = "live") => ~(ghostQ[w] # -1 /\ ghostQ[w] = hash[w])
\* HashChangeLifts (SPEC:38; ISO:236-245): after a hash change, it can run again (it is not held).
HashChangeLifts ==
  \A w \in Agents : (Started /\ loaded[w] = "held") => ghostQ[w] = hash[w]

\* SampleNeverQuarantined and SampleLiveInSafeMode (brief; SPEC:40 "each agent widget is off"; IDX:42-47): the built-in sample
\* is never quarantined, and it is live in safe mode.
SampleNeverQuarantined == quar[Sample] = NoQ
SampleLiveInSafeMode == (Started /\ host.safe) => loaded[Sample] = "live"

\* RecordOnlyBlamesItsHost (SUP:52-55,65-66; ISO:8): a record blames only the crash of the Host that wrote it.
RecordOnlyBlamesItsHost == last.blamed => (last.pid # 0 /\ last.srcPid = last.pid)

\* ProvisionalOnlyOnAbort (SUP:81-86; ISO:225-229): a provisional record blames only after an abort.
ProvisionalOnlyOnAbort ==
  /\ last.src = "prov" => last.death = "abort"
  /\ \A w \in Widgets : quar[w].src = "prov" => quar[w].death = "abort"

\* InnocentNeverQuarantined (SPEC:16-20,28): a widget whose code did not run when its Host died is never quarantined.
InnocentNeverQuarantined ==
  \A w \in Widgets : quar[w] # NoQ => quar[w].running = w

\* ProvisionalGoneAfterBeat (SPEC:28; WDW:5-6,150-157): the provisional record is gone once the heartbeat came back.
ProvisionalGoneAfterBeat == (Started /\ ~provAt) => ~OwnProv

\* ReplacementFailsLoudly (supervisor.replacement_restart; SUP DesktopHostSupervisor doc): a replacement
\* Host that Electron main started after a failed install, and that died before it was ready, gives the
\* DSH fatal dialog, with no restart behind it.
ReplacementFailsLoudly == upd = "failed" => (sup = "fatal" /\ timer = -1 /\ host = NoHost)
\* NoHostWhileInstalling (supervisor.replacement_restart; SUP disarm): while the installer owns the quit,
\* no Host runs and no restart waits.
NoHostWhileInstalling == upd = "install" => (host = NoHost /\ timer = -1)

TypeOK ==
  /\ sup \in {"run", "fatal", "gaveUp"}
  /\ stall \in 0..TIdle
  /\ run \in Widgets \cup {None, HostCode} /\ slot \in Widgets \cup {None}
  /\ upd \in {"no", "prep", "install", "replace", "replaced", "failed"}
=============================================================================
