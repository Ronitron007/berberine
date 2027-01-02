import Foundation

final class Exchange {
  let message: Outgoing
  var pending: [RequestID: Request] = [:]
  var cancelled: Set<RequestID> = []
  var aborted = false
  var socket: Socket?

  init(_ message: Outgoing) {
    self.message = message
    for request in message.requests { pending[request.id] = request }
  }
}

final class Recovery {
  var result: Result<Binding, Error>?
}

final class Connector {
  private static let retryFloor: TimeInterval = 0.1
  private static let stackSize = 256 * 1024

  private let app: String
  private let budget: TimeInterval
  private let handshake: Handshake
  private let output = NSLock()
  private let state = NSCondition()
  private var owners: [RequestID: Exchange] = [:]
  private var binding: Binding?
  private var recovery: Recovery?
  private var generation = 0
  private var host: String?
  private var negotiated = ""

  init(app: String, portFile: String, budget: TimeInterval) {
    self.app = app
    self.budget = budget
    handshake = Handshake(app: app, portFile: portFile, log: { log(app, $0) })
  }

  private func locked<T>(_ body: () throws -> T) rethrows -> T {
    state.lock()
    defer { state.unlock() }
    return try body()
  }

  private func write(_ line: [UInt8]) {
    output.lock()
    defer { output.unlock() }
    let bytes = line + [UInt8(ascii: "\n")]
    var sent = 0
    while sent < bytes.count {
      let n = bytes.withUnsafeBytes { Darwin.write(STDOUT_FILENO, $0.baseAddress! + sent, bytes.count - sent) }
      if n >= 0 {
        sent += n
      } else if errno == EAGAIN {
        var item = pollfd(fd: STDOUT_FILENO, events: Int16(POLLOUT), revents: 0)
        poll(&item, 1, -1)
      } else if errno != EINTR {
        exit(0)
      }
    }
  }

  private func write(_ line: String) { write(Array(line.utf8)) }

  private func writeError(_ id: RequestID?, code: Int, text: String, data: String? = nil) {
    let tail = data.map { ",\"data\":{\($0)}" } ?? ""
    write(Array("{\"jsonrpc\":\"2.0\",\"id\":".utf8) + (id?.raw ?? Array("null".utf8)) + Array(",\"error\":{\"code\":\(code),\"message\":\(quoted(text))\(tail)}}".utf8))
  }

  func flush() {
    output.lock()
  }

  func refuseLongLine() {
    writeError(nil, code: -32700, text: "Parse error", data: "\"detail\":\"the line is larger than 16 MiB\"")
  }

  func accept(_ line: [UInt8]) {
    if line.allSatisfy({ $0 == 0x20 || (0x09...0x0d).contains($0) }) { return }
    guard let json = JSONText(line) else {
      writeError(nil, code: -32700, text: "Parse error")
      return
    }
    guard json.kind == .object || !json.elements.isEmpty else {
      writeError(nil, code: -32600, text: "Invalid Request")
      return
    }
    let message = Outgoing(bytes: line, json: json)
    if let id = message.cancels { cancel(id) }
    let exchange = Exchange(message)
    let duplicates: [Request] = locked {
      let taken = message.requests.filter { owners[$0.id] != nil }
      if taken.isEmpty { for id in exchange.pending.keys { owners[id] = exchange } }
      return taken
    }
    guard duplicates.isEmpty else {
      refuse(message, duplicates)
      return
    }
    start { [self] in run(exchange) }
  }

  private func start(_ work: @escaping () -> Void) {
    let thread = Thread(block: work)
    thread.stackSize = Connector.stackSize
    thread.start()
  }

  private func refuse(_ message: Outgoing, _ duplicates: [Request]) {
    let detail = "\"detail\":\"a request with this id is still pending; nothing of this line was sent\""
    let ids = duplicates.map { String(decoding: $0.id.raw, as: UTF8.self) }.joined(separator: ",")
    writeError(nil, code: -32600, text: "Invalid Request", data: "\(detail),\"ids\":[\(ids)]")
    let taken = Set(duplicates.map(\.id))
    for request in message.requests where !taken.contains(request.id) {
      writeError(request.id, code: -32600, text: "Invalid Request", data: detail)
    }
  }

  private func cancel(_ id: RequestID) {
    locked {
      guard let exchange = owners.removeValue(forKey: id) else { return }
      exchange.pending[id] = nil
      exchange.cancelled.insert(id)
      guard exchange.pending.isEmpty else { return }
      exchange.aborted = true
      exchange.socket?.abort()
      state.broadcast()
    }
  }

  private func run(_ exchange: Exchange) {
    do {
      try send(exchange)
      fail(exchange, Failure(reason: .badAnswer, text: "", detail: "the answer had no reply for this id"))
    } catch let failure as Failure {
      if locked({ exchange.aborted }) { return }
      log(app, failure.text)
      fail(exchange, failure)
    } catch {
      return
    }
  }

  private func fail(_ exchange: Exchange, _ failure: Failure) {
    let left = locked {
      let left = exchange.message.requests.filter { exchange.pending.removeValue(forKey: $0.id) != nil }
      for request in left { owners[request.id] = nil }
      return left
    }
    let detail = failure.detail.map { ",\"detail\":\(quoted($0))" } ?? ""
    for request in left {
      writeError(request.id, code: failure.reason.code, text: failure.reason.text(port: failure.port), data: "\"reason\":\"\(failure.reason.rawValue)\"\(detail)")
    }
  }

  private func pause(_ exchange: Exchange, until: Date) throws {
    try locked {
      while !exchange.aborted, state.wait(until: until) {}
      if exchange.aborted { throw CancellationError() }
    }
  }

  private func bind(_ exchange: Exchange, deadline: Date) throws -> Binding {
    state.lock()
    defer { state.unlock() }
    if let binding { return binding }
    let current = recovery ?? startRecovery()
    while true {
      if exchange.aborted { throw CancellationError() }
      if let result = current.result { return try result.get() }
      guard state.wait(until: deadline) else {
        throw Retry(wait: 0, text: "the handshake did not end within the budget of this message")
      }
    }
  }

  private func startRecovery() -> Recovery {
    let started = Recovery()
    recovery = started
    generation += 1
    start { [self, generation] in
      let result = Result { try handshake.run(generation: generation, deadline: Date(timeIntervalSinceNow: Handshake.timeout)) }
      finish(started, result)
    }
    return started
  }

  private func finish(_ started: Recovery, _ result: Result<Binding, Error>) {
    if case .success(let bound) = result, locked({ host != nil && host != bound.nonce }) {
      write("{\"jsonrpc\":\"2.0\",\"method\":\"notifications/tools/list_changed\"}")
    }
    locked {
      if case .success(let bound) = result {
        host = bound.nonce
        binding = bound
      }
      started.result = result
      recovery = nil
      state.broadcast()
    }
  }

  private func drop(_ failed: Binding) {
    locked { if binding?.generation == failed.generation { binding = nil } }
  }

  private func send(_ exchange: Exchange) throws {
    let headers = exchange.message.headers(negotiated: locked { negotiated })
    guard headers.allSatisfy({ isHeaderSafe($0.1) }) else {
      throw Failure(reason: .badAnswer, text: "a header value of this message is not valid")
    }
    let deadline = Date(timeIntervalSinceNow: budget)
    var unauthorized = 0
    while true {
      guard deadline > Date() else { throw Failure(reason: .notRunning, text: "berberine did not answer within the budget") }
      do {
        let bound = try bind(exchange, deadline: deadline)
        guard let response = try post(exchange, headers, bound, deadline) else {
          unauthorized += 1
          if unauthorized >= 2 { throw Failure(reason: .notRunning, text: "berberine refused the token twice (401)") }
          continue
        }
        try relay(exchange, response, bound)
        return
      } catch let retry as Retry {
        guard deadline > Date() else { throw Failure(reason: .notRunning, text: retry.text) }
        try pause(exchange, until: min(deadline, Date(timeIntervalSinceNow: max(retry.wait, Connector.retryFloor))))
      }
    }
  }

  private func post(_ exchange: Exchange, _ headers: [(String, String)], _ bound: Binding, _ deadline: Date) throws -> HTTPResponse? {
    let socket: Socket
    do {
      socket = try Socket.connect(port: bound.port, deadline: deadline)
    } catch let error as TransportError {
      drop(bound)
      throw Retry(wait: 0, text: error.text)
    }
    try locked {
      if exchange.aborted { throw CancellationError() }
      exchange.socket = socket
    }
    let body = exchange.message.bytes
    let head = postHead(port: bound.port, path: "/mcp", headers: headers + [("authorization", "Bearer \(bound.token)")], length: body.count)
    let response: HTTPResponse
    do {
      try? socket.write(head + body, deadline: nil)
      response = try HTTPResponse(socket: socket, deadline: nil)
    } catch let error as TransportError {
      throw try lost(exchange, bound, "the connection dropped after the request was sent: \(error.text)")
    }
    if isStarting(response) {
      drop(bound)
      throw Retry(wait: response.retryAfter, text: "berberine is starting (503)")
    }
    if response.status == 401 {
      drop(bound)
      return nil
    }
    if response.status == 502 { throw try lost(exchange, bound, "berberine answered 502; the request may have run") }
    return response
  }

  private func lost(_ exchange: Exchange, _ bound: Binding, _ text: String) throws -> Failure {
    if locked({ exchange.aborted }) { throw CancellationError() }
    drop(bound)
    return Failure(reason: .outcomeUnknown, text: text)
  }

  private func relay(_ exchange: Exchange, _ response: HTTPResponse, _ bound: Binding) throws {
    do {
      if response.status == 202 || response.status == 204 { return }
      if !(200..<300).contains(response.status) {
        relayRefusal(exchange, try response.body())
        let detail = "berberine answered \(response.status)"
        throw Failure(reason: .badAnswer, text: "no usable answer: \(detail)", detail: detail)
      }
      if exchange.message.requests.isEmpty {
        while try response.next() != nil {}
        return
      }
      switch response.mediaType {
      case "text/event-stream":
        var events = EventStream()
        while let piece = try autoreleasepool(invoking: { try response.next() }) {
          autoreleasepool {
            events.feed(piece) { data in if let json = JSONText(data) { deliver(exchange, json) } }
          }
        }
      case "application/json":
        guard let json = JSONText(try response.body()) else {
          throw Failure(reason: .badAnswer, text: "no usable answer: the body is not JSON", detail: "the answer is not JSON")
        }
        for item in json.kind == .array ? json.elements : [json] { deliver(exchange, item) }
      default:
        throw Failure(reason: .badAnswer, text: "no usable answer: an unexpected content type", detail: "the answer has an unexpected content type")
      }
    } catch let error as TransportError {
      throw try lost(exchange, bound, "the answer was cut: \(error.text)")
    }
  }

  private func relayRefusal(_ exchange: Exchange, _ body: [UInt8]) {
    guard let json = JSONText(body) else { return }
    for item in json.kind == .array ? json.elements : [json] {
      guard let error = item["error"], error.kind == .object, item["jsonrpc"]?.string == "2.0", item["id"]?.isNull == true else {
        deliver(exchange, item)
        continue
      }
      for request in locked({ Array(exchange.pending.values) }) where settle(exchange, request.id) {
        write(Array("{\"jsonrpc\":\"2.0\",\"id\":".utf8) + request.id.raw + Array(",\"error\":".utf8) + error.oneLine + Array("}".utf8))
      }
    }
  }

  private func settle(_ exchange: Exchange, _ id: RequestID) -> Bool {
    locked {
      guard exchange.pending.removeValue(forKey: id) != nil else { return false }
      owners[id] = nil
      return true
    }
  }

  private func deliver(_ exchange: Exchange, _ json: JSONText) {
    guard json["jsonrpc"]?.string == "2.0", json["error"].map({ $0.kind == .object }) ?? true else { return }
    if json["method"] == nil, let id = RequestID(json["id"]) {
      let request = locked { exchange.pending[id] }
      if !settle(exchange, id), locked({ exchange.cancelled.contains(id) }) { return }
      if request?.method == "initialize", let version = json["result"]?["protocolVersion"]?.string {
        locked { negotiated = version < Outgoing.modernRevision ? version : "" }
      }
    }
    write(json.oneLine)
  }
}

func log(_ app: String, _ text: String) {
  FileHandle.standardError.write(Data("berberine-mcp[\(app)]: \(text)\n".utf8))
}
