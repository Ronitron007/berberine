---------------------------- MODULE WindowState ----------------------------
(***************************************************************************)
(* The window data of the widget windows: the record of each slug in the   *)
(* host, the mirror of it in Electron main, and the screen.                *)
(*                                                                         *)
(* Spec: docs/specs/window-manager.md (window_manager.data, .route,        *)
(* .tools, .pill, .pill.buttons, .move, .panel, .shortcuts,                *)
(* .agent_choices, .agent_minimise, .auto_minimise, .open),                *)
(* docs/specs/main-widget.md (main_widget.window_state), and               *)
(* docs/specs/dock.md (dock.eye.rules).                                    *)
(*                                                                         *)
(* Design = "code" is main at 0d332c50f0. Design = "spec" is the code plus *)
(* the merged specs of the units that are not built at 0d332c50f0:         *)
(* wm.protect_choices (the setting Protect), wm.agent_minimise,            *)
(* wm.auto_minimise, wm.shortcuts (Minimise all, Bring all to front), and  *)
(* the Show of dock.eye, which also sets minimised to false.               *)
(*                                                                         *)
(* Code (line numbers at 0d332c50f0):                                      *)
(*   W   berberine/widgets/src/index.ts: windowData 1334, shownOf 1370,   *)
(*       pushEvent 1379, eventsHello 1392, the window frame of             *)
(*       domain/changed 1400-1408, addWindowRoute 1915, start 2108         *)
(*       (added 2130, entry.end 2132), changeWindow 2237, setWindowShown   *)
(*       2248, forgetWindow 2252, writeWindowDefaults 2261, setWindow 2292 *)
(*   E   apps/desktop/src/berberine-windows.ts: hostReady 248, hostGone   *)
(*       256, halt 270, read 296, sync 322, obey 336, open 362, show 426,  *)
(*       present 438, close 553, apply 565, choose 598, flush 609, send    *)
(*       636, rematch 661, toggle 727, closeChosen 748, minimiseChosen     *)
(*       762, dragged 778, chipDragged 791                                 *)
(*   P   apps/desktop/src/berberine-window-place.ts: withPending 137,     *)
(*       settleChoice 172                                                  *)
(*   B   apps/desktop/src/berberine-window-bar.ts: startDrag 603, endDrag *)
(*       623, chipPress 722, the closed handler 396-401                    *)
(*   MB  apps/desktop/src/berberine-menu-bar.ts: show 149-152, after-hide *)
(*       154-158, giveFocusBack 243-254                                    *)
(*   M   berberine/widget-main/src/index.ts: setEnabled 608, remove 635,  *)
(*       setShown 653, changeWindow 670, the actions 901-908               *)
(*   G   berberine/shell/src/main-widget/grid.ts: showAllSlugs 83,        *)
(*       hideAllSlugs 88                                                   *)
(*   C   berberine/mcp/src/creation.ts: remove 1046 (forgetWindow 1076)   *)
(*   X   berberine/mcp/src/index.ts: window_set 1236, windowSlug 1279     *)
(*                                                                         *)
(* Each step is one run of code between two awaits, or one event that     *)
(* Electron main or the host handles. The frames of GET /api/widgets/events*)
(* come in order on one stream. The answer of a POST of the route comes on *)
(* another connection, so it can come before or after a frame.             *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Slugs,     \* the slugs of the widget windows, a subset of {"s1", "s2"}
          Design,    \* "code" or "spec"
          Protect,   \* the setting window.protectChoices (spec variant). The code refuses as if it is TRUE.
          Mutant,    \* "none", or one broken variant (see the mutant table of the skill)
          Fixes,     \* the fixes of the findings that the run adds: {} or {"rematch"}
          MaxSteps,  \* bound on the steps of the operator, the panel, the agent, and the widget life
          MaxKills   \* bound on the host kills

Designed == Design = "spec"
Order == <<"s1", "s2">>
Fields == {"shown", "min", "layer", "locked", "pos", "chip", "auto"}
(* The fields that `chosen` can name (W WINDOW_CHOICES 232). `shown` is not an operator choice. `auto` is the spec. *)
Choices == Fields \ {"shown"}
(* The window data of a slug with no record (W windowData 1334, WINDOW_DEFAULTS). pos "d" is a drop of the operator, *)
(* "a" a place of an agent. chip "c" is a place of the chip that the operator dragged.                                  *)
Default == [shown |-> TRUE, min |-> FALSE, layer |-> "top", locked |-> FALSE, pos |-> "none", chip |-> "none", auto |-> FALSE]
Views == [shown: BOOLEAN, min: BOOLEAN, layer: {"top", "normal"}, locked: BOOLEAN,
          pos: {"none", "d", "a"}, chip: {"none", "c"}, auto: BOOLEAN]
(* A change, and the choices that wait, are partial functions: their domain is the set of the fields that they name. *)
NoChange == [f \in {} |-> TRUE]
Ch(f, v) == [g \in {f} |-> v]
Put(p, f, v) == [g \in DOMAIN p \cup {f} |-> IF g = f THEN v ELSE p[g]]
Partial(p) == DOMAIN p \subseteq Fields /\ \A f \in DOMAIN p : [Default EXCEPT ![f] = p[f]] \in Views
WithPending(h, p) == [f \in Fields |-> IF f \in DOMAIN p THEN p[f] ELSE h[f]]
NoHello == [x \in Slugs |-> Default]
Frame(t, s, d) == [t |-> t, s |-> s, d |-> d, ls |-> {}, h |-> NoHello]
EmitIf(q, fr, c) == IF c THEN Append(q, fr) ELSE q
AllChecks == {"choice", "lock"}
Job(s, kind, ch, by, rid, from, chk) == [s |-> s, kind |-> kind, ch |-> ch, by |-> by, rid |-> rid, from |-> from, chk |-> chk]

VARIABLES
  \* the host
  up,       \* the host runs and is ready
  conn,     \* Electron main reads GET /api/widgets/events of this host
  live,     \* per slug: "live" (a live entry), "off" (turned off), "removed"
  rv,       \* per slug: the stored record (the table `windows` of the domain `widgets`), as the frames give it
  rc,       \* per slug: `chosen` of the record
  chain,    \* the window changes in their turn on the domain write chain (W changeWindow 2237: windowTail)
  sse,      \* the frames on the stream to Electron main, in order
  \* Electron main (E)
  win,      \* per slug: a window is open
  hd,       \* per slug: the data of the last frame (E this.host)
  md,       \* per slug: the data that the window shows (E this.data), with `shown` (E entry.shown)
  pd,       \* per slug: the operator choices that wait for the host (E this.pending)
  pm,       \* per slug: who made a waiting minimise: "op", "all" (Minimise all), "auto" (auto-minimise), or "none"
  vis,      \* per slug: the window shows on the screen
  cv,       \* per slug: the chip (the minimised form) shows on the screen
  drag,     \* per slug: a drag on the grip lasts
  snd,      \* per slug: the choices of the send in progress (E this.sending), else NoChange
  sfrom,    \* per slug: pm at the send
  sst,      \* per slug: the send: "idle", "wire" (to the host), "host" (in the chain), "answer" (the answer comes back)
  ans,      \* per slug: the answer of the send: "none", "stored", "later"
  lst,      \* per slug: the stream of the current host listed the slug (E this.listed)
  focus,    \* the key window: a slug, "panel", or "other" (another app)
  before,   \* the widget window that had the focus when the panel opened (MB focusedBefore), or "none"
  \* ghosts
  bad,      \* the names of the rules that a step broke
  preRm,    \* per slug: the fields of the choices that waited when the Remove of main forgot the record
  n,        \* the steps of the operator, the panel, the agent, and the widget life
  kills

hostVars == <<up, conn, live, rv, rc, chain, sse>>
sendVars == <<snd, sfrom, sst, ans>>
vars == <<up, conn, live, rv, rc, chain, sse, win, hd, md, pd, pm, vis, cv, drag, snd, sfrom, sst, ans, lst,
          focus, before, bad, preRm, n, kills>>

TypeOK ==
  /\ up \in BOOLEAN /\ conn \in BOOLEAN
  /\ live \in [Slugs -> {"live", "off", "removed"}]
  /\ rv \in [Slugs -> Views] /\ rc \in [Slugs -> SUBSET Choices]
  /\ win \in [Slugs -> BOOLEAN] /\ hd \in [Slugs -> Views] /\ md \in [Slugs -> Views]
  /\ \A x \in Slugs : Partial(pd[x]) /\ Partial(snd[x])
  /\ pm \in [Slugs -> {"none", "op", "all", "auto"}] /\ sfrom \in [Slugs -> {"none", "op", "all", "auto"}]
  /\ vis \in [Slugs -> BOOLEAN] /\ cv \in [Slugs -> BOOLEAN] /\ drag \in [Slugs -> BOOLEAN]
  /\ sst \in [Slugs -> {"idle", "wire", "host", "answer"}] /\ ans \in [Slugs -> {"none", "stored", "later"}]
  /\ lst \in [Slugs -> BOOLEAN]
  /\ focus \in Slugs \cup {"panel", "other"} /\ before \in Slugs \cup {"none"}
  /\ preRm \in [Slugs -> SUBSET Fields] /\ n \in 0..MaxSteps /\ kills \in 0..MaxKills

---------------------------------------------------------------------------
(* The Electron side of a step as one record, so that the parts of a step compose. *)
EOf == [md |-> md, pd |-> pd, pm |-> pm, vis |-> vis, cv |-> cv, drag |-> drag, focus |-> focus,
        before |-> before, bad |-> bad, preRm |-> preRm]
SetE(e) == /\ md' = e.md /\ pd' = e.pd /\ pm' = e.pm /\ vis' = e.vis /\ cv' = e.cv /\ drag' = e.drag
           /\ focus' = e.focus /\ before' = e.before /\ bad' = e.bad /\ preRm' = e.preRm

(* E present 438: a shown window that is not minimised shows with showInactive(). A shown minimised window hides, and *)
(* its chip shows. A hidden window hides its chip too. Mutant present_ignores_shown: the window shows when it is not   *)
(* minimised, with no check of the shown state. Mutant minimise_keeps_window: Minimise shows the chip and keeps the  *)
(* window.                                                                                                           *)
VisOf(w, m) == w /\ (m.shown \/ Mutant = "present_ignores_shown") /\ (~m.min \/ Mutant = "minimise_keeps_window")
ChipOf(w, m) == w /\ m.shown /\ m.min

(* Show or hide the window and the chip of s as E present does. A window that hides loses the focus. Mutant           *)
(* restore_takes_focus: an open uses show() in place of showInactive(), so it takes the focus. With byFrame, the open  *)
(* comes from a frame of the host: an agent restore, the Show of main, a Turn on, or a host start.                   *)
Present(e, s, w, byFrame) ==
  LET v == VisOf(w, e.md[s])
      steal == v /\ ~e.vis[s] /\ Mutant = "restore_takes_focus"
  IN [e EXCEPT !.vis[s] = v, !.cv[s] = ChipOf(w, e.md[s]),
               !.focus = IF steal THEN s ELSE IF e.focus = s /\ ~v THEN "other" ELSE @,
               !.bad = IF steal /\ byFrame THEN @ \cup {"restorefocus"} ELSE @]
PresentAll(e, S, w, byFrame) ==
  LET e1 == IF "s1" \in S THEN Present(e, "s1", w["s1"], byFrame) ELSE e
  IN IF "s2" \in S THEN Present(e1, "s2", w["s2"], byFrame) ELSE e1

(* E choose 598: keep one operator choice of s. It waits until the host has it. *)
Choose(e, s, f, v, from) ==
  [e EXCEPT !.pd[s] = Put(@, f, v),
            !.pm[s] = IF f = "min" THEN (IF v THEN from ELSE "none") ELSE @,
            !.preRm[s] = @ \ {f}]

(* E minimiseChosen 762: Minimise (true) or a click on the chip (false). It does nothing when the data has the value. *)
MinimiseChosen(e, s, v, from, w) ==
  IF e.md[s].min = v THEN e
  ELSE Choose(Present([e EXCEPT !.md[s].min = v], s, w, FALSE), s, "min", v, from)

(* spec window_manager.auto_minimise: at the blur of window t, a window with autoMinimise that is shown and not        *)
(* minimised minimises through minimiseChosen. The window that the step hid lost the focus too, but its data is then  *)
(* hidden or minimised, so the rule does nothing for it. Mutant auto_no_guard: no check of shown and minimised.       *)
Blur(e, t, w) ==
  IF t \in Slugs /\ e.focus # t /\ Designed /\ w[t] /\ e.md[t].auto
     /\ (Mutant = "auto_no_guard" \/ (e.md[t].shown /\ ~e.md[t].min))
  THEN LET e1 == [e EXCEPT !.md[t].min = TRUE,
                           !.bad = IF e.md[t].shown /\ ~e.md[t].min THEN @ ELSE @ \cup {"auto"}]
       IN Choose(Present(e1, t, w[t], FALSE), t, "min", TRUE, "auto")
  ELSE e

Ext == n < MaxSteps
Step == n' = n + 1
ElectronOnly == UNCHANGED <<hostVars, win, hd, lst, sendVars, kills>>

---------------------------------------------------------------------------
(* Steps of the operator on a widget window. Each one is an operator choice that E sends to the route. *)

(* Close in the more menu, or the red button of the wide pill (E closeChosen 748, spec window_manager.pill). *)
OpClose(s) ==
  /\ Ext /\ vis[s]
  /\ LET e1 == Present([EOf EXCEPT !.md[s].shown = FALSE], s, win[s], FALSE)
     IN SetE(Blur(Choose(e1, s, "shown", FALSE, "none"), focus, win))
  /\ Step /\ ElectronOnly

(* Minimise in the more menu, or the yellow button (E minimiseChosen 762). A lock does not stop it. *)
OpMinimise(s) ==
  /\ Ext /\ vis[s] /\ ~md[s].min
  /\ SetE(Blur(MinimiseChosen(EOf, s, TRUE, "op", win[s]), focus, win))
  /\ Step /\ ElectronOnly

(* A click on the chip (B chipPress 722, E minimiseChosen 762). The code opens the window with showInactive().       *)
(* spec window_manager.auto_minimise: with autoMinimise, the click opens the window with the focus. Mutant           *)
(* chip_no_focus: it opens with no focus also with autoMinimise.                                                     *)
OpRestore(s) ==
  /\ Ext /\ cv[s] /\ md[s].min
  /\ LET e1 == MinimiseChosen(EOf, s, FALSE, "op", win[s])
         auto == Designed /\ md[s].auto
         e2 == IF auto /\ Mutant # "chip_no_focus" /\ e1.vis[s] THEN [e1 EXCEPT !.focus = s] ELSE e1
         e3 == IF auto /\ e2.focus # s THEN [e2 EXCEPT !.bad = @ \cup {"autofocus"}] ELSE e2
     IN SetE(Blur(e3, focus, win))
  /\ Step /\ ElectronOnly

(* Keep on top and Lock position in the more menu (E toggle 727). *)
OpLayer(s) ==
  /\ Ext /\ vis[s]
  /\ LET v == IF md[s].layer = "top" THEN "normal" ELSE "top"
     IN SetE(Choose([EOf EXCEPT !.md[s].layer = v], s, "layer", v, "none"))
  /\ Step /\ ElectronOnly
OpLock(s) ==
  /\ Ext /\ vis[s]
  /\ SetE(Choose([EOf EXCEPT !.md[s].locked = ~md[s].locked], s, "locked", ~md[s].locked, "none"))
  /\ Step /\ ElectronOnly

(* spec window_manager.auto_minimise: Minimise When Inactive in the more menu. A switch to on minimises nothing now. *)
OpAuto(s) ==
  /\ Ext /\ Designed /\ vis[s]
  /\ SetE(Choose([EOf EXCEPT !.md[s].auto = ~md[s].auto], s, "auto", ~md[s].auto, "none"))
  /\ Step /\ ElectronOnly

(* A press on the grip (B startDrag 603): the bar starts a drag only when the data of the window is not locked        *)
(* (E movable). Mutant drag_ignores_lock: the drag starts also on a locked window.                                  *)
DragStart(s) ==
  /\ Ext /\ vis[s] /\ ~drag[s]
  /\ (~md[s].locked \/ Mutant = "drag_ignores_lock")
  /\ SetE([EOf EXCEPT !.drag[s] = TRUE, !.bad = IF md[s].locked THEN @ \cup {"lock"} ELSE @])
  /\ Step /\ ElectronOnly

(* The release of the grip (B endDrag 623, E dragged 778): the position of the window is an operator choice. A drag *)
(* that did not move stores nothing; the model has only drags that move. The release is part of the drag, so it does *)
(* not count as a step.                                                                                              *)
DragEnd(s) ==
  /\ drag[s]
  /\ SetE(Choose([EOf EXCEPT !.drag[s] = FALSE, !.md[s].pos = "d"], s, "pos", "d", "none"))
  /\ UNCHANGED n /\ ElectronOnly

(* A drag of the chip to a new place (B chipPress 722, E chipDragged 791). *)
ChipDrag(s) ==
  /\ Ext /\ cv[s] /\ md[s].chip = "none"
  /\ SetE(Choose([EOf EXCEPT !.md[s].chip = "c"], s, "chip", "c", "none"))
  /\ Step /\ ElectronOnly

---------------------------------------------------------------------------
(* The focus. A click in a window gives it the focus. A click in another app, or on the menu bar icon, takes it.    *)
(* spec window_manager.auto_minimise names these losses of the focus.                                               *)
ClickIn(s) ==
  /\ Ext /\ vis[s] /\ focus # s
  /\ SetE(Blur([EOf EXCEPT !.focus = s], focus, win))
  /\ Step /\ ElectronOnly
ClickOut ==
  /\ Ext /\ focus # "other"
  /\ SetE(Blur([EOf EXCEPT !.focus = "other", !.before = IF focus = "panel" THEN "none" ELSE @], focus, win))
  /\ Step /\ ElectronOnly
(* A click on the menu bar icon opens the panel (MB show 149-152): it keeps the widget window that had the focus. *)
PanelOpen ==
  /\ Ext /\ focus # "panel"
  /\ SetE(Blur([EOf EXCEPT !.focus = "panel", !.before = IF focus \in Slugs THEN focus ELSE "none"], focus, win))
  /\ Step /\ ElectronOnly
(* A second click closes the panel (MB after-hide 154-158, giveFocusBack 243-254): the widget window that had the      *)
(* focus gets it again when it is visible. Else the app before it gets the keys. Mutant panel_focus_hidden: no check *)
(* of isVisible(), and focus() of a hidden window shows it (a guess, spec window_manager.open, the close of the panel). *)
PanelClose ==
  /\ Ext /\ focus = "panel"
  /\ LET b == before
         give == b \in Slugs /\ win[b] /\ (vis[b] \/ Mutant = "panel_focus_hidden")
     IN SetE(IF give THEN [EOf EXCEPT !.focus = b, !.before = "none", !.vis[b] = TRUE]
                     ELSE [EOf EXCEPT !.focus = "other", !.before = "none"])
  /\ Step /\ ElectronOnly

---------------------------------------------------------------------------
(* The shortcuts of the spec (window_manager.shortcuts). Electron main owns them, so they work while the host is down. *)

(* Minimise all: for each shown window that is not minimised, the path of minimiseChosen. Mutant min_all_hidden: the *)
(* set has each window that is not minimised, also a hidden one.                                                    *)
MinimiseAll ==
  /\ Ext /\ Designed
  /\ LET T == {x \in Slugs : win[x] /\ (md[x].shown \/ Mutant = "min_all_hidden") /\ ~md[x].min}
         mc(e, x) == LET e1 == MinimiseChosen(e, x, TRUE, "all", win[x])
                     IN IF md[x].shown THEN e1 ELSE [e1 EXCEPT !.bad = @ \cup {"minall"}]
         e1 == IF "s1" \in T THEN mc(EOf, "s1") ELSE EOf
         e2 == IF "s2" \in T THEN mc(e1, "s2") ELSE e1
     IN /\ T # {}
        /\ SetE(Blur(e2, focus, win))
  /\ Step /\ ElectronOnly

(* Bring all to front: each window on the screen comes in front with showInactive(); the app in front keeps the     *)
(* focus, and no window data changes. The model has no order of the windows, so the step changes nothing. Mutant     *)
(* front_shows: it calls show(), so a widget window takes the focus.                                                 *)
BringAllToFront ==
  /\ Ext /\ Designed
  /\ \E x \in Slugs : vis[x]
  /\ IF Mutant = "front_shows"
     THEN LET t == CHOOSE x \in Slugs : vis[x]
          IN SetE(Blur([EOf EXCEPT !.focus = t, !.bad = @ \cup {"front"}], focus, win))
     ELSE UNCHANGED <<md, pd, pm, vis, cv, drag, focus, before, bad, preRm>>
  /\ Step /\ ElectronOnly

---------------------------------------------------------------------------
(* The panel of main. Each action is one host call of main (M), which runs one change on the write chain. The route *)
(* and these actions refuse a slug with no live entry (W setWindow 2292, setWindowShown 2248).                      *)
PanelJob(s, kind, ch, rid) ==
  /\ Ext /\ up /\ live[s] = "live"
  /\ chain' = Append(chain, Job(s, kind, ch, "op", rid, "none", AllChecks))
  /\ Step
  /\ UNCHANGED <<up, conn, live, rv, rc, sse, win, hd, md, pd, pm, vis, cv, drag, sendVars, lst, focus, before, bad,
                 preRm, kills>>

(* Show and Hide (M setShown 653, W setWindowShown 2248), from the eye of a tile or the row of the detail. The panel  *)
(* offers Show for a hidden window and Hide for a shown one (dock.eye.today). spec dock.eye.rules: the eye also offers *)
(* Show for a minimised window, and Show also sets minimised to false.                                                *)
PanelShow(s) == (~rv[s].shown \/ (Designed /\ rv[s].min)) /\ PanelJob(s, "show", NoChange, "panel")
PanelHide(s) == rv[s].shown /\ PanelJob(s, "hide", NoChange, "panel")
(* setLayer, setLock, and resetPosition (M changeWindow 670, W setWindow 2292 with `by` operator). A switch of the   *)
(* detail sends the value that the record does not have. spec window_manager.auto_minimise adds the auto switch.     *)
PanelSet(s, f, v) == rv[s][f] # v /\ PanelJob(s, "set", Ch(f, v), "panel")
PanelReset(s) == PanelJob(s, "reset", NoChange, "panel")

(* Show all and Hide all call show or hide one time for each window in their set (G showAllSlugs 83, hideAllSlugs 88): *)
(* Show all takes each hidden window, and Hide all each shown window. The panel reads the sets from the query of main. *)
Batch(kind, S) ==
  LET ord == SelectSeq(Order, LAMBDA x : x \in S)
  IN [i \in 1..Len(ord) |-> Job(ord[i], kind, NoChange, "op", "all", "none", AllChecks)]
ShowAll ==
  /\ Ext /\ up
  /\ LET S == {x \in Slugs : live[x] = "live" /\ ~rv[x].shown}
     IN S # {} /\ chain' = chain \o Batch("show", S)
  /\ Step
  /\ UNCHANGED <<up, conn, live, rv, rc, sse, win, hd, md, pd, pm, vis, cv, drag, sendVars, lst, focus, before, bad,
                 preRm, kills>>
HideAll ==
  /\ Ext /\ up
  /\ LET S == {x \in Slugs : live[x] = "live" /\ rv[x].shown}
     IN S # {} /\ chain' = chain \o Batch("hide", S)
  /\ Step
  /\ UNCHANGED <<up, conn, live, rv, rc, sse, win, hd, md, pd, pm, vis, cv, drag, sendVars, lst, focus, before, bad,
                 preRm, kills>>

(* The life of a widget. A Turn off and a removal end the entry (W entry.end 2132): the frame `removed`. A Turn on and *)
(* an install start an entry (W start 2108): the frame `added` with the whole window data. A write of a slug with no  *)
(* live entry sends no frame (W 1403).                                                                                *)
LifeStep(s, from, to, frame, forget) ==
  /\ Ext /\ up /\ live[s] \in from
  /\ live' = [live EXCEPT ![s] = to]
  /\ sse' = CASE frame = "removed" -> EmitIf(sse, Frame("removed", s, Default), conn /\ live[s] = "live")
              [] frame = "added" -> EmitIf(sse, Frame("added", s, rv[s]), conn)
  /\ chain' = IF forget THEN Append(chain, Job(s, "forget", NoChange, "op", "panel", "none", AllChecks)) ELSE chain
  /\ Step
  /\ UNCHANGED <<up, conn, rv, rc, win, hd, md, pd, pm, vis, cv, drag, sendVars, lst, focus, before, bad, preRm, kills>>

(* Turn off and Turn on of main (M setEnabled 608). The record stays. *)
TurnOff(s) == LifeStep(s, {"live"}, "off", "removed", FALSE)
TurnOn(s) == LifeStep(s, {"off"}, "live", "added", FALSE)
(* The Remove of main (M remove 635, C remove 1046): the bundles go, then forgetWindow deletes the record (C 1076). *)
RemoveMain(s) == LifeStep(s, {"live", "off"}, "removed", "removed", TRUE)
(* An agent widget_remove keeps the record (C remove 1046, no forgetWindow). *)
AgentRemove(s) == LifeStep(s, {"live"}, "removed", "removed", FALSE)
(* widget_install of a removed slug. The installer is serial (C serial), so the forget of a Remove ran before it. *)
Install(s) ==
  /\ \A i \in 1..Len(chain) : ~(chain[i].s = s /\ chain[i].kind = "forget")
  /\ LifeStep(s, {"removed"}, "live", "added", FALSE)

(* An agent call of window_set (X window_set 1236, windowSlug 1279, W setWindow 2292 with `by` agent). The code takes *)
(* layer, locked, and x and y (and width and height, not in the model). spec window_manager.agent_minimise and         *)
(* window_manager.auto_minimise add minimised and autoMinimise. The call checks `chosen` and the lock at its turn on    *)
(* the chain. Mutant choice_check_at_call: it checks `chosen` at the call. Mutant lock_check_at_call: it checks the    *)
(* lock at the call.                                                                                                   *)
AgentChanges ==
  {Ch("layer", v) : v \in {"top", "normal"}} \cup {Ch("locked", b) : b \in BOOLEAN} \cup {Ch("pos", "a")}
  \cup {[f \in {"layer", "pos"} |-> IF f = "layer" THEN "normal" ELSE "a"]}
  \cup (IF Designed THEN {Ch("min", b) : b \in BOOLEAN} \cup {Ch("auto", b) : b \in BOOLEAN} ELSE {})
AgentSet(s, ch) ==
  /\ Ext /\ up /\ live[s] = "live"
  /\ LET named == DOMAIN ch
         early == (Mutant = "choice_check_at_call" /\ named \cap rc[s] # {})
                  \/ (Mutant = "lock_check_at_call" /\ "pos" \in named /\ rv[s].locked)
         chk == CASE Mutant = "choice_check_at_call" -> {"lock"}
                  [] Mutant = "lock_check_at_call" -> {"choice"}
                  [] OTHER -> AllChecks
     IN chain' = IF early THEN chain ELSE Append(chain, Job(s, "set", ch, "agent", "agent", "none", chk))
  /\ Step
  /\ UNCHANGED <<up, conn, live, rv, rc, sse, win, hd, md, pd, pm, vis, cv, drag, sendVars, lst, focus, before, bad,
                 preRm, kills>>

---------------------------------------------------------------------------
(* The host and the connections. *)

(* E hostReady 248 and connect 278: Electron main reads the events of the ready host. The first frame is `hello`      *)
(* (W eventsHello 1392): each live slug and its whole window data.                                                   *)
Connect ==
  /\ up /\ ~conn
  /\ conn' = TRUE
  /\ sse' = <<[t |-> "hello", s |-> "-", d |-> Default, ls |-> {x \in Slugs : live[x] = "live"}, h |-> rv]>>
  /\ UNCHANGED <<up, live, rv, rc, chain, win, hd, md, pd, pm, vis, cv, drag, sendVars, lst, focus, before, bad, preRm,
                 n, kills>>

(* E read 296: one frame. `hello` (E sync 322) closes each window that it does not list and obeys each slug.        *)
(* `added` and `window` obey one slug (E obey 336). `removed` closes the window (E close 553). E obey: the data is the *)
(* data of the frame with each waiting choice over it (P withPending 137), and the shown state is the waiting Close, *)
(* else the shown state of the frame. A drag keeps its place (E apply 565). Mutant frames_win: the frame wins over    *)
(* the waiting choices. Mutant lock_ends_drag: a frame that locks the window ends a drag with no drop.                *)
FrameArrive ==
  /\ sse # <<>>
  /\ LET fr == Head(sse)
         act(x) == CASE fr.t = "hello" -> (IF x \in fr.ls THEN "obey" ELSE "close")
                     [] fr.t \in {"added", "window"} /\ fr.s = x -> "obey"
                     [] fr.t = "removed" /\ fr.s = x -> "close"
                     [] OTHER -> "none"
         data(x) == IF fr.t = "hello" THEN fr.h[x] ELSE fr.d
         mine(x) == IF Mutant = "frames_win" THEN data(x) ELSE WithPending(data(x), pd[x])
         nwin == [x \in Slugs |-> CASE act(x) = "obey" -> TRUE [] act(x) = "close" -> FALSE [] OTHER -> win[x]]
         ends(x) == Mutant = "lock_ends_drag" /\ act(x) = "obey" /\ drag[x] /\ mine(x).locked /\ ~md[x].locked
         e0 == [EOf EXCEPT !.md = [x \in Slugs |-> IF act(x) = "obey" THEN mine(x) ELSE md[x]],
                           !.drag = [x \in Slugs |-> IF act(x) = "close" \/ ends(x) THEN FALSE ELSE drag[x]],
                           !.bad = IF \E x \in Slugs : ends(x) THEN @ \cup {"drop"} ELSE @]
         e1 == PresentAll(e0, {x \in Slugs : act(x) # "none"}, nwin, TRUE)
     IN /\ SetE(Blur(e1, focus, nwin))
        /\ win' = nwin
        /\ hd' = [x \in Slugs |-> IF act(x) = "obey" THEN data(x) ELSE hd[x]]
        /\ lst' = [x \in Slugs |-> CASE act(x) = "obey" -> TRUE [] act(x) = "close" -> FALSE [] OTHER -> lst[x]]
        /\ sse' = Tail(sse)
  /\ UNCHANGED <<up, conn, live, rv, rc, chain, sendVars, n, kills>>

(* E flush 609: one send of the waiting choices of s at a time, to a ready host whose stream listed s. *)
Flush(s) ==
  /\ up /\ lst[s] /\ sst[s] = "idle" /\ DOMAIN pd[s] # {}
  /\ snd' = [snd EXCEPT ![s] = pd[s]] /\ sfrom' = [sfrom EXCEPT ![s] = pm[s]] /\ sst' = [sst EXCEPT ![s] = "wire"]
  /\ UNCHANGED <<hostVars, win, hd, md, pd, pm, vis, cv, drag, ans, lst, focus, before, bad, preRm, n, kills>>

(* The POST reaches the route (W addWindowRoute 1915, setWindow 2292). A slug with no live entry gives no-window, *)
(* which E send 636 takes as `later`: the choices wait.                                                          *)
RouteArrive(s) ==
  /\ up /\ sst[s] = "wire"
  /\ IF live[s] = "live"
     THEN /\ chain' = Append(chain, Job(s, "set", snd[s], "op", "route", sfrom[s], AllChecks))
          /\ sst' = [sst EXCEPT ![s] = "host"] /\ UNCHANGED ans
     ELSE /\ sst' = [sst EXCEPT ![s] = "answer"] /\ ans' = [ans EXCEPT ![s] = "later"] /\ UNCHANGED chain
  /\ UNCHANGED <<up, conn, live, rv, rc, sse, win, hd, md, pd, pm, vis, cv, drag, snd, sfrom, lst, focus, before, bad,
                 preRm, n, kills>>

(* One change at its turn on the write chain (W changeWindow 2237): it reads the record, and it writes at most once.  *)
(* W setWindow 2292: an agent change checks `chosen` (operator-choice) and the lock for x and y (window-locked), and a *)
(* refused change writes nothing. An operator change adds the name of each field to `chosen`. reset deletes the       *)
(* position, the chip place, and their names. spec window_manager.agent_choices: with Protect false, an agent change  *)
(* writes a field with an operator choice and removes its name. W setWindowShown 2248: Show and Hide write `shown`;    *)
(* spec dock.eye.rules: Show also writes minimised false as an operator choice. W forgetWindow 2252: the record goes.  *)
(* The write is durable, so the host sends the frame `window` for a live slug (W 1400-1408).                          *)
(* Mutants: lock_blocks_all (the lock refuses each agent change), per_field (a refused field is dropped, and the other *)
(* fields land), agent_keeps_chosen (an agent change keeps `chosen` with Protect false), show_keeps_min (Show keeps     *)
(* minimised), reset_keeps_chip (reset keeps the chip place).                                                        *)
ChainTurn ==
  /\ up /\ chain # <<>>
  /\ LET j == Head(chain)
         s == j.s
         r == rv[s]
         c == rc[s]
         named == DOMAIN j.ch
         agent == j.by = "agent"
         protOn == ~Designed \/ Protect
         taken == IF agent /\ "choice" \in j.chk /\ protOn THEN named \cap c ELSE {}
         lockHit == agent /\ "lock" \in j.chk /\ r.locked /\ ("pos" \in named \/ Mutant = "lock_blocks_all")
         refused == taken # {} \/ lockHit
         lands == CASE ~refused -> named
                    [] Mutant = "per_field" -> named \ (taken \cup (IF lockHit THEN {"pos"} ELSE {}))
                    [] OTHER -> {}
         unmin == Designed /\ Mutant # "show_keeps_min"
         wrote == j.kind \in {"show", "hide", "forget", "reset"} \/ lands # {}
         nr == CASE j.kind = "forget" -> Default
                 [] j.kind = "show" -> [r EXCEPT !.shown = TRUE, !.min = IF unmin THEN FALSE ELSE @]
                 [] j.kind = "hide" -> [r EXCEPT !.shown = FALSE]
                 [] j.kind = "reset" -> [r EXCEPT !.pos = "none", !.chip = IF Mutant = "reset_keeps_chip" THEN @ ELSE "none"]
                 [] OTHER -> [f \in Fields |-> IF f \in lands THEN j.ch[f] ELSE r[f]]
         nc == CASE j.kind = "forget" -> {}
                 [] j.kind = "show" -> (IF unmin THEN c \cup {"min"} ELSE c)
                 [] j.kind = "hide" -> c
                 [] j.kind = "reset" -> c \ (IF Mutant = "reset_keeps_chip" THEN {"pos"} ELSE {"pos", "chip"})
                 [] ~agent -> c \cup (lands \cap Choices)
                 [] Designed /\ ~Protect /\ Mutant # "agent_keeps_chosen" -> c \ lands
                 [] OTHER -> c
         broke == (IF agent /\ "pos" \in lands /\ r.locked THEN {"lock"} ELSE {})
                  \cup (IF lockHit /\ "pos" \notin named THEN {"lockonly"} ELSE {})
                  \cup (IF agent /\ protOn /\ lands \cap c # {} THEN {"prot"} ELSE {})
                  \cup (IF agent /\ Designed /\ ~Protect /\ lands \cap nc # {} THEN {"clear"} ELSE {})
                  \cup (IF refused /\ lands # {} THEN {"partial"} ELSE {})
                  \cup (IF j.rid = "route" /\ named \cap preRm[s] # {} THEN {"old"} ELSE {})
                  \cup (IF j.rid = "route" /\ j.from \in {"all", "auto"} /\ "min" \in named /\ nr.min /\ ~nr.shown
                        THEN {"hidmin"} ELSE {})
                  \cup (IF j.kind = "show" /\ Designed /\ ~(nr.shown /\ ~nr.min) THEN {"show"} ELSE {})
                  \cup (IF j.kind = "show" /\ j.rid = "all" /\ r.min /\ ~nr.min THEN {"showall"} ELSE {})
                  \cup (IF j.kind = "reset" /\ ~(nr.pos = "none" /\ nr.chip = "none" /\ {"pos", "chip"} \cap nc = {})
                        THEN {"reset"} ELSE {})
         \* The choices that waited in Electron main when the Remove of main forgot the record. A stored answer on its
         \* way back settles the fields that it sent.
         waited == {f \in DOMAIN pd[s] : ~(sst[s] = "answer" /\ ans[s] = "stored" /\ f \in DOMAIN snd[s] /\ pd[s][f] = snd[s][f])}
     IN /\ chain' = Tail(chain)
        /\ rv' = [rv EXCEPT ![s] = IF wrote THEN nr ELSE r]
        /\ rc' = [rc EXCEPT ![s] = IF wrote THEN nc ELSE c]
        /\ sse' = EmitIf(sse, Frame("window", s, nr), wrote /\ live[s] = "live" /\ conn)
        /\ bad' = bad \cup broke
        /\ preRm' = IF j.kind = "forget" THEN [preRm EXCEPT ![s] = waited] ELSE preRm
        /\ IF j.rid = "route"
           THEN sst' = [sst EXCEPT ![s] = "answer"] /\ ans' = [ans EXCEPT ![s] = "stored"]
           ELSE UNCHANGED <<sst, ans>>
  /\ UNCHANGED <<up, conn, live, win, hd, md, pd, pm, vis, cv, drag, snd, sfrom, lst, focus, before, n, kills>>

(* The answer of a send reaches E flush 609. `later`: the choices wait, and a later flush sends them again. `stored`: *)
(* P settleChoice 172 drops each choice that did not change after the send. The window keeps its data: only a        *)
(* `refused` answer calls E rematch 661. Fix rematch: a stored answer also makes the window match the last frame with *)
(* the choices that still wait.                                                                                       *)
AnswerArrive(s) ==
  /\ sst[s] = "answer"
  /\ sst' = [sst EXCEPT ![s] = "idle"] /\ ans' = [ans EXCEPT ![s] = "none"]
  /\ snd' = [snd EXCEPT ![s] = NoChange] /\ sfrom' = [sfrom EXCEPT ![s] = "none"]
  /\ IF ans[s] = "later"
     THEN UNCHANGED <<md, pd, pm, vis, cv, drag, focus, before, bad, preRm>>
     ELSE LET keep == {f \in DOMAIN pd[s] : ~(f \in DOMAIN snd[s] /\ pd[s][f] = snd[s][f])}
              np == [f \in keep |-> pd[s][f]]
              e1 == [EOf EXCEPT !.pd[s] = np, !.pm[s] = IF "min" \in keep THEN @ ELSE "none"]
              e2 == IF "rematch" \in Fixes /\ win[s]
                    THEN Present([e1 EXCEPT !.md[s] = WithPending(hd[s], np)], s, win[s], TRUE)
                    ELSE e1
          IN SetE(Blur(e2, focus, win))
  /\ UNCHANGED <<hostVars, win, hd, lst, n, kills>>

(* The host dies. The chain and the stream end. E hostGone 256 and halt 270 clear the listed slugs. A send to the dead *)
(* host, and an answer that did not reach Electron main, give `later` (E send 636), so the choices wait for the next   *)
(* host. The windows stay open.                                                                                       *)
HostKill ==
  /\ Ext /\ up /\ kills < MaxKills
  /\ up' = FALSE /\ conn' = FALSE /\ sse' = <<>> /\ chain' = <<>>
  /\ lst' = [x \in Slugs |-> FALSE]
  /\ sst' = [x \in Slugs |-> IF sst[x] = "idle" THEN "idle" ELSE "answer"]
  /\ ans' = [x \in Slugs |-> IF sst[x] = "idle" THEN "none" ELSE "later"]
  /\ kills' = kills + 1 /\ Step
  /\ UNCHANGED <<live, rv, rc, win, hd, md, pd, pm, vis, cv, drag, snd, sfrom, focus, before, bad, preRm>>

(* The supervisor starts the next host. Each slug comes back as it was: live, off, or removed. *)
HostStart ==
  /\ ~up
  /\ up' = TRUE
  /\ UNCHANGED <<conn, live, rv, rc, chain, sse, win, hd, md, pd, pm, vis, cv, drag, sendVars, lst, focus, before, bad,
                 preRm, n, kills>>

(* The bound of the behavior is reached. *)
Done == n = MaxSteps /\ UNCHANGED vars

Init ==
  /\ up = TRUE /\ conn = FALSE
  /\ live = [x \in Slugs |-> "live"]
  /\ rv = [x \in Slugs |-> Default] /\ rc = [x \in Slugs |-> {}]
  /\ chain = <<>> /\ sse = <<>>
  /\ win = [x \in Slugs |-> FALSE] /\ hd = [x \in Slugs |-> Default] /\ md = [x \in Slugs |-> Default]
  /\ pd = [x \in Slugs |-> NoChange] /\ pm = [x \in Slugs |-> "none"]
  /\ vis = [x \in Slugs |-> FALSE] /\ cv = [x \in Slugs |-> FALSE] /\ drag = [x \in Slugs |-> FALSE]
  /\ snd = [x \in Slugs |-> NoChange] /\ sfrom = [x \in Slugs |-> "none"]
  /\ sst = [x \in Slugs |-> "idle"] /\ ans = [x \in Slugs |-> "none"]
  /\ lst = [x \in Slugs |-> FALSE]
  /\ focus = "other" /\ before = "none"
  /\ bad = {} /\ preRm = [x \in Slugs |-> {}] /\ n = 0 /\ kills = 0

Next ==
  \/ \E s \in Slugs : OpClose(s) \/ OpMinimise(s) \/ OpRestore(s) \/ OpLayer(s) \/ OpLock(s) \/ OpAuto(s)
                      \/ DragStart(s) \/ DragEnd(s) \/ ChipDrag(s) \/ ClickIn(s)
  \/ ClickOut \/ PanelOpen \/ PanelClose \/ MinimiseAll \/ BringAllToFront
  \/ \E s \in Slugs : PanelShow(s) \/ PanelHide(s) \/ PanelReset(s)
                      \/ (\E v \in {"top", "normal"} : PanelSet(s, "layer", v))
                      \/ (\E b \in BOOLEAN : PanelSet(s, "locked", b))
                      \/ (Designed /\ \E b \in BOOLEAN : PanelSet(s, "auto", b))
  \/ ShowAll \/ HideAll
  \/ \E s \in Slugs : TurnOff(s) \/ TurnOn(s) \/ RemoveMain(s) \/ AgentRemove(s) \/ Install(s)
  \/ \E s \in Slugs : \E ch \in AgentChanges : AgentSet(s, ch)
  \/ Connect \/ FrameArrive \/ ChainTurn \/ HostKill \/ HostStart
  \/ \E s \in Slugs : Flush(s) \/ RouteArrive(s) \/ AnswerArrive(s)
  \/ Done

Spec == Init /\ [][Next]_vars

---------------------------------------------------------------------------
(* The rules. Each cites its spec section. *)

(* main_widget.window_state, window_manager.pill (Close): a hidden window never shows, as a window or as a chip. *)
HiddenNeverOnScreen == \A x \in Slugs : ~md[x].shown => (~vis[x] /\ ~cv[x])

(* window_manager.pill (Minimise, Chip), dock.decisions ("A widget has one minimised form only"): a minimised window   *)
(* shows only its minimised form, never the window and the chip at one time.                                          *)
OneFormOnly == \A x \in Slugs : ~(vis[x] /\ cv[x]) /\ (md[x].min => ~vis[x]) /\ (cv[x] => md[x].min)

(* window_manager.data (the frames carry the whole window data), main_widget.window_state ("Electron main obeys it"): *)
(* when no frame, write, or send of a slug is on its way, the window of a live slug shows its record, also after a    *)
(* host restart, and a slug with no live entry has no window.                                                         *)
Quiet(x) == up /\ conn /\ sse = <<>> /\ chain = <<>> /\ sst[x] = "idle" /\ DOMAIN pd[x] = {} /\ ~drag[x]
MirrorConverges ==
  \A x \in Slugs : Quiet(x) => (IF live[x] = "live" THEN win[x] /\ md[x] = rv[x] ELSE ~win[x])

(* window_manager.route, window_manager.shortcuts.minimise ("the choices wait and go to the next host"): an operator  *)
(* choice that waits for the host wins over the frames, so the window keeps it.                                       *)
WaitingChoiceWins == \A x \in Slugs : win[x] => \A f \in DOMAIN pd[x] : md[x][f] = pd[x][f]

(* window_manager.move ("After a drag, Electron main sends the new position to the host one time"): a drag that the   *)
(* operator ends always becomes a choice of its drop, also when an agent write or a lock lands during the drag.       *)
DropKept == "drop" \notin bad

(* window_manager.pill (Grip: "A locked window does not move"), window_manager.tools, window_manager.agent_choices    *)
(* ("A lock stops each move of an agent, also while choice protection is off"): a drag never starts on a window that  *)
(* shows locked, and an agent position never lands on a locked record.                                                *)
LockStopsMoves == "lock" \notin bad

(* window_manager.pill.buttons ("A lock stops only a move"), window_manager.agent_minimise, window_manager.provisional  *)
(* (a lock does not stop a resize): window-locked refuses only a change with a position.                              *)
LockOnlyStopsMoves == "lockonly" \notin bad

(* window_manager.tools, window_manager.agent_choices: while choice protection is on (the code: always), an agent      *)
(* change never writes a field that `chosen` names.                                                                   *)
ProtectedChoiceKept == "prot" \notin bad

(* window_manager.agent_choices, window_manager.data (`chosen`): while choice protection is off, an agent change       *)
(* removes the name of each field that it writes from `chosen`.                                                       *)
AgentClearsChoice == "clear" \notin bad

(* window_manager.tools ("A call with one refused field changes no field"): a refused change writes nothing. *)
RefusalChangesNothing == "partial" \notin bad

(* window_manager.defaults ("The Remove of main deletes the record. The next install of the slug is a new widget"),   *)
(* main_widget.window_state: no operator choice that waited before the Remove of main reaches the record after it.     *)
RemoveForgets == "old" \notin bad

(* window_manager.agent_minimise ("A restore by an agent shows the window with no focus"), window_manager.auto_minimise *)
(* ("Each other open gives no focus"): an open from a frame never takes the focus.                                     *)
AgentRestoreNoFocus == "restorefocus" \notin bad

(* window_manager.pill (Chip), window_manager.route (`reset`): Reset position clears the place of the window and of   *)
(* the chip, and their names in `chosen`.                                                                              *)
ResetClearsBoth == "reset" \notin bad

(* dock.eye.rules ("Show always puts the window on screen"): a Show of main leaves the record shown and not minimised. *)
ShowEndsOnScreen == "show" \notin bad

(* dock.eye.rules ("Show all does not open a minimised window"): Show all never makes a minimised record not          *)
(* minimised.                                                                                                          *)
ShowAllKeepsMinimised == "showall" \notin bad

(* window_manager.auto_minimise ("The rule acts only on a shown window that is not minimised"): auto-minimise acts    *)
(* only on a window that shows shown and not minimised.                                                               *)
AutoMinimiseOnScreenOnly == "auto" \notin bad

(* window_manager.shortcuts.minimise ("A hidden window stays hidden"): Minimise all never minimises a window that     *)
(* shows hidden.                                                                                                       *)
MinimiseAllSkipsHidden == "minall" \notin bad

(* window_manager.shortcuts.minimise ("A hidden window stays hidden, and it does not get the minimised state"),         *)
(* window_manager.auto_minimise: a minimise of Minimise all or of auto-minimise never lands on a hidden record.         *)
HiddenGetsNoMinimise == "hidmin" \notin bad

(* window_manager.auto_minimise ("A click on the minimised form of a window with the option opens the window with the  *)
(* focus"): after such a click, the window has the focus.                                                              *)
AutoOpenTakesFocus == "autofocus" \notin bad

(* window_manager.shortcuts.front ("The app in front keeps the focus"): Bring all to front never gives a widget window *)
(* the focus.                                                                                                          *)
FrontKeepsFocus == "front" \notin bad

=============================================================================
