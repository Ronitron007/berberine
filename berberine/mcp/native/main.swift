import Foundation

let lineLimit = 16 * 1024 * 1024
let readSize = 64 * 1024
let flushLimit: TimeInterval = 2
let usage = "usage: berberine-mcp --app <id>\n  <id>: the chat app, 1 to 64 printable ASCII characters (for example claude-desktop)\n"

func parseApp(_ arguments: [String]) -> String? {
  var app: String?
  var rest = arguments[...]
  while let argument = rest.popFirst() {
    if argument == "--app" {
      guard let value = rest.popFirst() else { return nil }
      app = value
    } else if argument.hasPrefix("--app=") {
      app = String(argument.dropFirst("--app=".count))
    } else {
      return nil
    }
  }
  guard let app, (1...64).contains(app.utf8.count), app.utf8.allSatisfy({ (0x20...0x7e).contains($0) }) else { return nil }
  return app
}

func connectorHome(_ environment: [String: String]) -> String {
  let user = environment["HOME"].flatMap { $0.isEmpty ? nil : $0 } ?? NSHomeDirectory()
  let configured = ["BERBERINE_HOME", "DSH_HOME"].compactMap { environment[$0] }
    .first { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
  guard let configured else { return user + "/.berberine" }
  if configured == "~" { return user }
  if configured.hasPrefix("~/") { return user + configured.dropFirst(1) }
  return URL(fileURLWithPath: configured).standardizedFileURL.path
}

func readLines(_ connector: Connector) {
  var line: [UInt8] = []
  var tooLong = false
  var chunk = [UInt8](repeating: 0, count: readSize)
  func finish() {
    if line.last == UInt8(ascii: "\r") { line.removeLast() }
    autoreleasepool {
      if tooLong || line.count > lineLimit { connector.refuseLongLine() } else { connector.accept(line) }
    }
    line = []
    tooLong = false
  }
  while true {
    let count = read(STDIN_FILENO, &chunk, readSize)
    if count < 0, errno == EINTR { continue }
    if count < 0, errno == EAGAIN {
      var item = pollfd(fd: STDIN_FILENO, events: Int16(POLLIN), revents: 0)
      poll(&item, 1, -1)
      continue
    }
    if count <= 0 { break }
    var rest = chunk[..<count]
    while !rest.isEmpty {
      let end = rest.firstIndex(of: UInt8(ascii: "\n"))
      let piece = rest[..<(end ?? rest.endIndex)]
      if line.count + piece.count > lineLimit + 1 {
        tooLong = true
        line = []
      }
      if !tooLong { line += piece }
      guard end != nil else { break }
      finish()
      rest = rest[(piece.endIndex + 1)...]
    }
  }
  if tooLong || !line.isEmpty { finish() }
}

let arguments = Array(CommandLine.arguments.dropFirst())
if arguments == ["--check"] { exit(0) }
guard let app = parseApp(arguments) else {
  FileHandle.standardError.write(Data(usage.utf8))
  exit(2)
}
signal(SIGPIPE, SIG_IGN)
let environment = ProcessInfo.processInfo.environment
let budget = environment["BERBERINE_ADAPTER_BUDGET_MS"].flatMap(Double.init) ?? 10_000
let connector = Connector(app: app, portFile: connectorHome(environment) + "/berberine/mcp.json", budget: budget / 1000)
readLines(connector)
Thread.detachNewThread {
  Thread.sleep(forTimeInterval: flushLimit)
  exit(0)
}
connector.flush()
exit(0)
