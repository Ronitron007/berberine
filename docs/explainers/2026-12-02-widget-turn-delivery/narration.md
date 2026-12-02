## the_gap

A person opens a review widget on the desktop. The person selects a choice and presses Submit. An agent started that review, and the agent must now read the choice.

But the agent does not know that the person pressed the button. This video shows why, and how we close that gap.

Here is the whole path. The page of the widget sends the click to the widget host. The widget host is the deepWidgets process that runs the server code of each widget. The widget host writes the new state. Then it adds one line to the change log. The change log is a list of each change, in order.

The last part of the path does not exist. Nothing carries the news from the change log to the agent.

## client_and_server

The agent talks to deepWidgets through MCP, the Model Context Protocol. MCP has two sides.

The first side is the agent app. An agent app is a program such as Claude Code or Codex. It holds the model, and it shows the chat.

Inside the agent app is a client. A client is the part that talks to one MCP server. The deepWidgets MCP server lives in the widget host.

Keep this picture. The model sits in the agent app. The client stands between the model and the server.

## request_and_response

The client and the server send small JSON messages. There are three kinds, and the first two come as a pair.

A request is a message that asks for something. Each request has an id. A response is the answer to one request, and it carries the same id.

So the client always knows which answer belongs to which question. A request with id seven gets a response with id seven.

Think of a counter in a shop. You get a ticket with a number, and the shop gives your order to that number.

## notification

The third kind is a notification. A notification is a message with no id. The receiver must not answer it.

Think of a note on the counter. You read it, and you do not reply.

This is the trap. Most notifications only tell the other side that something occurred. The other side decides what to do.

A request expects a response. A notification gets nothing.

## two_pipes

These messages need a pipe. MCP names the pipe a transport. MCP defines two standard transports.

The first transport uses standard input and standard output. The agent app starts the server as a second program and writes lines to it.

The second transport uses HTTP. The client sends each request as an HTTP request.

In the newest revision of MCP, a server does not send news of a change by itself. The client must ask first. For news of a change, the client sends a listen request and keeps it open.

deepWidgets uses both transports. The agent app starts a small adapter on standard input and standard output. The adapter sends each message to the widget host through HTTP.

## tools

Now, what can the client ask for? The most important thing is a tool. A tool is a function that the server offers and the model can use.

The model decides to use a tool. The client sends a request with the name of the tool and its input. The server runs the function. The response carries the tool result, and the tool result goes back to the model.

This is the important path. The model asked a question, so the model reads the answer.

deepWidgets offers tools such as widget list, widget describe, and widget call.

## resources

The server can also offer resources. A resource is a piece of data with an address, such as a file.

A client can listen for changes of a resource. When the resource changes, the server sends a notification.

That notification carries only the address. It does not carry the new data. The client must read the resource again.

And remember the rule for a notification. The client gets it. MCP does not say that the model gets it.

## who_acts

Here is the center of this video. A turn is one round of work by the model. The model reads its input, uses tools, and stops.

A tool result arrives in a turn, because the model asked for it. So the model acts on a tool result.

A notification arrives at the client. MCP does not tell the client to start a turn. MCP does not tell the client to show the notification to the model.

So in MCP without extensions, a server has one sure way to reach the model. It answers a request that the model made.

## time_limits

Then one question follows. How long can a server wait before it answers a tool request?

MCP gives no number. Each agent app sets its own time limit.

Codex gives a tool sixty seconds by default. You can change this setting. In the main chat, Claude Code moves a tool to the background after two minutes.

So our server must answer in less than sixty seconds.

## what_exists_today

deepWidgets already has one tool for changes. Its name is widget changes.

The agent gives it a cursor. A cursor is a mark for a place in the change log. The tool gives each change after that place, and a new cursor.

This works, but the agent must ask again and again. That method has a name, polling. Polling means that you ask on a schedule, with no knowledge of a change.

Polling has a cost. Each question is a tool request, and each tool request costs the model time and money. When nothing changed, the answer is empty.

## held_call

The spec adds one tool. Its name is widget await.

The agent gives it a cursor, as before. First, the widget host examines the change log. If a matching change is there, it answers at once.

If no change matches, the widget host keeps the request open. We name this a held call. A held call is a request that the server answers later, when it has news.

A matching change arrives, and the widget host answers. The tool result goes to the model, and the model continues its turn.

If no change matches in twenty-five seconds, the widget host answers "timeout". Then the agent asks again from the new cursor. So one held call replaces many rounds of polling.

## call_record

One problem stays. What does the change log record?

Today it records each write of state. But one press of Submit can write two times. The first write saves the choice. The second write marks the review as complete.

If the agent wakes after the first write, it reads a state that is half complete.

A Submit can also write and then fail. The change log still shows the write.

So the spec adds a call record. The widget host writes a call record when an action that changes state ends. A call record is one line in the change log. It carries the outcome, which is "ok" or an error code.

The agent waits for the call record with the outcome "ok". Then the review is really complete.

## worked_example

Follow one press of Submit from start to end. The values are examples.

The agent calls widget list and gets the cursor at change forty. Then it calls widget await for the widget "review", with the kind "call" and the action "submit".

The widget host examines the change log. Nothing is after change forty. So it keeps the held call open.

The person presses Submit. The page sends the action to the widget host. The first write lands, and the change log gets change forty-one, a state change by "user". The second write lands as change forty-two. The action ends, and the widget host adds change forty-three. This one is a call record with the outcome "ok".

Change forty-three matches. The widget host answers the held call with that change and the cursor at forty-three.

The model reads the tool result. It calls widget describe, reads the choice, and continues its work.

## what_ends_a_wait

A held call ends in one of four ways: a match, a timeout, an error, or a close.

A change matches, and the agent gets it. Or the time limit passes, and the agent gets "timeout" with a new cursor.

The third way is an error. If the widget host stops during a wait, the agent gets an error. The next call gets a reset.

A reset means that the change log can not answer from the cursor of the agent. Each start of the widget host makes a new change log. After a reset, the agent reads the widget again and then waits from the new cursor.

The fourth way is that the agent app closes the request. Then the widget host stops the wait, and nothing stays behind.

## own_write

There is one more trap. In a game, the agent writes a move and then waits for the move of the person.

But the write of the agent is a change too. So the held call ends at once, on the agent's own move.

The spec gives the tool an input for this, exclude self. With it, a change that the agent made does not match. Only a change from another writer can match.

## what_mcp_cannot_do

Now the limits, in plain words.

First, a held call works only in a turn. If the chat is idle, no request is open, and deepWidgets can not wake the agent. Claude Code has a preview feature that lets a server push news into an open chat. Our product does not use it. Codex documents no such way.

Second, a notification for a resource does not solve this. It carries only an address, and it stops at the client.

Third, the wait is short. It must end before sixty seconds, so a long wait is a chain of held calls.

Fourth, the change log keeps one thousand changes for all widgets together. A busy widget can push old changes out. Then a slow agent gets a reset and must read the widget again.

## the_plan

The plan has four units. Each unit is one pull request. The first three units each have a check that can fail.

The first unit adds the call record to the change log.

The second unit adds the tool widget await, with the input exclude self.

The third unit adds checks for the real path. A held call of thirty seconds must pass through the adapter on the standard input transport. If the widget host stops during a wait, the next call must give a reset.

The fourth unit is a run with Claude Code and with Codex. It records what each agent app really does at its time limit.

## recap

Return to the first picture. The page sends the click to the widget host. The widget host writes the state and adds a call record to the change log.

With the spec, the last part exists. The agent has a held call open, and the widget host answers it. The tool result reaches the model, and the model continues its turn.

The rule to remember is short. In MCP without extensions, a notification reaches the client. Only a response reaches the model.
