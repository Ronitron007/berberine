## the_gap

A person opens a review widget on the desktop. The person picks the plan Pro and presses Submit. An agent asked for this review, and the agent must now read the choice.

But nothing tells the agent that the person pressed the button. This video shows why, how we found a design, the mistakes we made on the way, and three real runs.

Here is the whole path. The page of the widget sends the click to the widget host. The widget host is the deepWidgets process that runs the server code of each widget. It writes the new state, and then it adds lines to the change log. The change log is the list of each change, in order.

The last part of the path is empty. Nothing carries the news from the change log to the agent.

## the_page_route

Look at the first part of the path. The page posts one message over HTTP to the widget host. The address names the widget by its slug. A slug is the short name of a widget. The body names the action and its input.

Here the action is submit, and the input is the choice Pro. The widget host runs the submit code of the widget. That code writes the state two times. The first write saves the choice. Then the code waits three hundred milliseconds, and the second write marks the review as complete.

The answer goes back to the page with the new state and the revision three. A revision is a number that grows by one at each write of state. The page knows. The agent does not.

## client_and_server

The agent talks to deepWidgets through MCP, the Model Context Protocol. MCP has two sides.

The first side is the agent app. An agent app is a program such as Claude Code or Codex. It holds the model, and it shows the chat.

Inside the agent app is a client. A client is the part that talks to one MCP server. The deepWidgets MCP server lives in the widget host.

Keep this picture. The model sits in the agent app. The client stands between the model and the server.

## request_and_response

The client and the server send small JSON messages. There are three kinds, and the first two come as a pair.

A request is a message that asks for something. Each request has an id. A response is the answer to one request, and it carries the same id.

On the screen is a real pair from our first run. The client sends a request with id four. It asks for the list of widgets. The response also has id four. So the client always knows which answer belongs to which question.

Think of a ticket at a shop counter. You get a number, and the shop calls that number when your order is ready.

## notification

The third kind is a notification. A notification is a message with no id. The receiver must not answer it.

On the screen is a real notification from our first run. The server tells the client that it accepted a listen request. A listen request is a request that stays open, so the server can send notifications on it. This message has a method and some data, but no id.

Think of a note on the counter. You read it, and you do not reply.

A request expects a response. A notification gets nothing back.

## transports

These messages need a pipe. MCP names the pipe a transport. MCP defines two standard transports.

The first transport uses standard input and standard output. The client starts the server as a child program and writes one JSON message on each line.

The second transport uses HTTP. The client sends each message as an HTTP request to one address.

deepWidgets uses both. Claude Code starts a small adapter on standard input and standard output. An adapter is a program that connects one transport to the other. Our adapter sends each message to the widget host through HTTP.

## tools

Now, what can the client ask for? The most important thing is a tool. A tool is a function that the server offers and the model can use.

The model decides to use a tool. The client sends a request with the name of the tool and its input. The server runs the function. The response carries the tool result, and the tool result goes back to the model.

On the screen is the real request for the tool widget describe, with the slug review. The tool result carries the state of the widget as text and as data.

This is the important path. The model asked a question, so the model reads the answer.

## resources

The server can also offer resources. A resource is a piece of data with an address, such as a file.

A client can open a listen request for changes of a resource. When the resource changes, the server sends a notification.

That notification carries only the address. It does not carry the new data. The client must read the resource again.

Now look at what Claude Code really asked for in our runs. Our server offers no resources. In each run, Claude Code sent one listen request, and it asked only for changes of the tool list. And the rule for a notification stays. The client gets it. MCP does not say that the model gets it.

## the_rule

Here is the center of this video. A turn is one round of work by the model. The model reads its input, uses tools, and stops.

A tool result arrives in a turn, because the model asked for it. So the model acts on a tool result.

A notification arrives at the client. The MCP specification does not tell the client to start a turn. It does not tell the client to show the notification to the model.

Core MCP is MCP with no extensions. In core MCP, a server has one sure way to reach the model. It answers a tool request that the model made. A notification about a resource reaches the client. A tool result reaches the model.

## time_limits

One question follows. How long can a server wait before it answers a tool request?

The MCP specification gives no number. Each agent app sets its own time limit.

Codex gives a tool sixty seconds by default. Claude Code waits about twenty-eight hours by default. But in the main chat, Claude Code moves a tool to the background after two minutes.

So our server must answer in less than sixty seconds, the lowest limit that we know.

## change_log

Now look at what deepWidgets already had. The change log lives in the memory of the widget host. It is one list for all widgets, and it keeps the last one thousand records.

A record is one line of the change log. On the screen is a real record from our first run. It has a sequence number, a time, the slug of the widget, and the kind. It also has a field with the name by, the action, and the state revision.

Before this work, the change log had four kinds: added, removed, state, and program. A state record means that a write of state landed. Each record gets the next sequence number.

## cursor

A cursor is a mark for a place in the change log. It has two parts with a colon between them.

The first part is the epoch. The epoch is a short random code that the widget host makes at each start. The second part is a sequence number. In our first run, the cursor was the epoch, a colon, and the number three. It means the place after record three.

When you ask for changes after a cursor, you get each record with a higher sequence number.

## reset

Sometimes the change log can not answer from a cursor. Then it gives a reset.

This occurs mainly in two cases. The first case is a cursor from an earlier start of the widget host. Its epoch is different, and the old log is gone, because the log lives only in memory.

The second case is a cursor that is too old. The log keeps one thousand records, so the oldest records fall off the end.

A reset carries a new cursor. The agent then reads the widget again, because it can not know what it missed.

## the_by_field

Each record has a field with the name by. It looks like the name of a person, but it is not. It names the door that the write came through.

A write through the page route gives the value user. A write through MCP gives the id of the agent. A write from host code gives the word plugin and the name of that code. Host code can also name its own writer. The widget host itself writes host for added and removed.

The page route is the address that the page sends its calls to. So user means only that the request came through the page route. In our runs, a script played the person through that route. Its records say user too.

## polling

deepWidgets already had a tool for changes. Its name is widget changes. The agent gives it a cursor. The tool gives each record after that cursor, and a new cursor.

This works, but the agent must ask again and again. That method has a name, polling. Polling means that you ask on a schedule, with no knowledge of a change.

Polling has a cost. Each question is a tool request, and each tool request costs the model time and money. When nothing changed, the answer is empty.

## held_call

The spec adds one tool. Its name is widget await.

The agent gives it a cursor, as before. First, the widget host examines the change log. If a matching record is there, and its call does not still run, it answers at once.

If no record matches, the widget host keeps the request open. We name this a held call. A held call is a request that the server answers later, when it has news. So one held call replaces many rounds of polling.

The tool adds a listener. A listener is a function that the change log calls for each new record. The tool examines the log and adds the listener with no await between the two. The widget host runs on one thread, so no record can land in a gap.

## await_inputs

The tool takes a few inputs. Since is the cursor. Slugs, kinds, and actions are filters. Exclude self skips the records of the agent itself. The time limit is twenty-five seconds by default and forty-five seconds at most.

The tool gives one of three results, or an error. Changed gives each matching record and a new cursor. Timeout gives only a cursor, and the agent waits again from it. Reset tells the agent to read the widget again.

Exclude self matters in a game. The agent writes a move and then waits for the move of the person. Without exclude self, the agent wakes on its own move.

## call_record

One problem stays. Look at our submit again. It writes two times, so the change log gets two state records.

If the agent wakes after the first state record, the review is only half complete. A submit can also write and then fail. The state record of that write stays in the log.

So the spec adds a call record. A mutation is an action that can change state. When a mutation call ends, the widget host adds one record of the kind call. Its outcome is ok, or the error code of the call.

On the screen are the real records of our submit. Two state records come first, then the call record with the outcome ok. An agent that waits for a submission waits for the call record.

## the_experiment

The spec was only text. So we built it on an experiment branch, with three commits.

The first commit added the call record and the tool widget await. It also added checks. A check is a script that starts a widget host, runs a case, and fails on a wrong result.

The plan also names a mutant for each code unit. A mutant is a small wrong change to the code. A good check must fail on it. Here is an example. The tool adds its listener but does not examine the log first. Then a write before the wait gives a timeout, and the check fails.

Then an independent reviewer ran the branch and tried to break it. The review gave four findings.

## split_wake

One finding was a split wake. A held wait with no kind filter woke up in the middle of a call.

Look at the real records of the submit in our first run. Record six is the first write. Record seven is the second write, and record eight is the call record. Records seven and eight landed three hundred fifteen milliseconds after record six.

The first commit ended the wait on the first match. Take an agent that waits for the action submit, with no kind filter. One of our runs had this wait, as you will see. The first commit would wake it at record six. The choice is in the state, but the review is not complete.

## the_fix

The fix is one rule. A held wait does not end in the middle of a call.

A state record with an action name comes from a mutation call that still runs. So the wait holds on. It ends when the call record of that widget lands, or at the time limit.

A state record with no action name comes from host code, such as a timer. It ends the wait at once, unless the wait already saw a call that still runs.

With the fix, the same submit gives one result with all three records: two state records and the call record. This ends the split wake. On the first commit, the new check would fail, so that commit acts as a mutant for it.

## mcp_off

Another finding was a wait that stayed open after the MCP server stopped. The MCP server is a plugin of the widget host. A plugin can stop or reload while the widget host runs.

The fix keeps a set of the held waits. When the plugin stops, it ends each wait with the error server stopped. The error tells the agent to call again with the same cursor.

The check turned the plugin off during a held wait. The wait ended five hundred seventeen milliseconds later, and its listener was gone.

## busy

A third finding was a call that ends busy. Busy means that the call did not run. For example, it waited too long behind another call of the same widget.

The check found no call record for it. This was not a defect. A call that never runs changes nothing, and its caller already has the error. The spec had no rule for this case, so we added one. A call that never runs gives no call record.

## split_reload

The last finding looked real, but it was not. The reviewer saw a held wait end with removed alone, during a reload. A reload logs removed, and then added for the new version.

But the proof stopped the plugin of a widget by hand and added it back later. No product flow does that. A real reload logs removed and added in one step, with no await between. So one result always has both records.

We added a rule for it, in the spec and in the code. A verifier then ran each real path and found no split. So we removed the rule again. A rule for a case that no flow has is only weight.

## real_run_setup

Then we ran a real agent. In the first run, the agent was Claude Code with the model Sonnet five point five. It had only the deepWidgets tools, and a widget host in a new folder.

On the screen is the exact prompt. It asks the agent to wait for the submit, and then to tell the choice. It also says, do not change the widget.

The widget review has three actions. Get reads the state. Save draft writes one time. Submit writes the choice, waits three hundred milliseconds, and writes complete.

Claude Code started our adapter on the standard input transport, through a small program that logs each message. A script played the person through the page route. It waited until the agent held a wait. Three seconds later, it saved a draft. Two seconds after that, it pressed submit.

## six_calls

In the first run, the agent made six tool calls. First, it called deepWidgets modes, as the server instructions say. A mode is a group of tools. The operator can turn each mode off, except the mode interact.

In its next answer, the model called three tools together. They were the guide of the mode interact, widget list, and widget describe. Widget list gave the cursor, the epoch and the number three. So the agent got the cursor before the read of the widget. The guide also gives this order.

Then it called widget await with the slug review, the kind call, and the action submit. It set the time limit to forty-five seconds. It set no exclude self. It did not write, so it needed none. After the answer, it called widget describe again and read the choice.

## the_timeline

Now follow the clock of the first run. Second zero is the start of the held wait.

At about three point two seconds, save draft landed as records four and five. Record five is a call record, but its action is save draft. The filter asked for submit, so the wait held on.

At about five point two seconds, the first write of submit landed as record six. Records seven and eight landed three hundred fifteen milliseconds later. Four milliseconds after record eight, the answer reached Claude Code.

The answer had one record: record eight, the call record, with the outcome ok. The agent read the widget and said the choice was Pro. The model wrote five hundred fifty-five tokens. Claude Code counted seven turns. Its turn is a smaller step than a turn in this video.

## three_runs

We did not stop at one run. With the same prompt, the same script, and the same limits, we ran Claude Code two more times. One run used Sonnet five point five again. The other run used Haiku five point five, a cheaper model.

On the screen are the tool calls of the three runs, side by side. The two Sonnet runs made the same six calls. Each one read the guide, and then it waited for the kind call and the action submit.

The Haiku run did not read the guide. Its first wait had the cursor, the slug review, and the time limit. It had no kind filter and no action filter. So the save of the draft ended it. The result had records four and five, the state record and the call record of save draft.

Haiku wrote that the person saved a draft but did not submit yet. Then it waited again, with the action submit. All three runs answered Pro.

## second_wait

Look at the second wait of Haiku. It had the action submit, but no kind filter. So record six, the first write of submit, matched it.

This is the case of the split wake. On the first commit, the wait would end at record six. On the fixed branch, the wait held on. It ended three hundred twenty-three milliseconds later, when record eight, the call record, landed.

The result had all three records of the submit. Four milliseconds after record eight, the answer reached Claude Code. Each of the three runs shows the same four milliseconds.

## what_the_runs_show

What do the three runs show? The right use of the tool is in the guide. To wait for a submission, the guide says, wait for the kind call. A cheaper model can skip the guide.

Each tool also has a description. A description is a short text that the server sends with the tool list. Widget await has a description too, but it does not tell the model to wait for the kind call.

From three runs, we infer one more point. Each model gets the tool descriptions with the tool list. A model gets the guide only when it calls the guide. So the description is a surer place for the rule. This is an inference, not a measured rule.

The Haiku run cost about three tenths of a cent. Each Sonnet run cost about five cents.

## limits

Now the limits, in plain words.

The change log is one list for all widgets. A widget that writes often can push the records of a quiet widget out. Then a slow agent gets a reset and must read the widget again.

There is no filter on the outcome yet. So a failed submit also wakes the agent, and the agent must check the outcome itself.

The rule for a submission is in the guide. Widget await does not state it in its description. A model that skips the guide does not get it.

A held call works only in a turn. In an idle chat, no request is open, and deepWidgets can not wake the agent. A long wait is a chain of held calls. After each timeout, the agent must call again.

## not_proven

And here is what the runs do not prove.

There are three runs, with one client. Two runs used Sonnet, and one run used Haiku. Each time, the person was the same fast script. So no wait reached its time limit, and the loop on timeout never ran. No run had a failed submit.

Each run used a widget host with no desktop app. So the runs did not test the desktop path, and no real page sent the clicks. The runs were also not fully cut off from the machine. The widget host used a new folder, but Claude Code still loaded its built-in plugins.

We merged no code. The tool lives on the experiment branch, in the mode interact, and the spec is still a proposal. The operator decides.

## recap

Return to the first picture. The page sends the click to the widget host. The widget host writes the state, and then it adds a call record to the change log.

With widget await, the last part of the path exists. The agent holds a call open, and the widget host answers it when the call record lands. The tool result reaches the model, and the model continues its turn.

The rule to remember is short. In core MCP, a notification reaches the client. A tool result reaches the model.
