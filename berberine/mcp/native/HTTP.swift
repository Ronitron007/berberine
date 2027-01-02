import Foundation

struct TransportError: Error {
  let text: String
}

final class Socket {
  private let lock = NSLock()
  private var fd: Int32
  private var aborted = false

  private init(fd: Int32) { self.fd = fd }
  deinit { close() }

  static func connect(port: UInt16, deadline: Date) throws -> Socket {
    let fd = Darwin.socket(AF_INET, SOCK_STREAM, 0)
    guard fd >= 0 else { throw TransportError(text: lastError()) }
    let socket = Socket(fd: fd)
    var on: Int32 = 1
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
    _ = fcntl(fd, F_SETFL, O_NONBLOCK)
    _ = fcntl(fd, F_SETFD, FD_CLOEXEC)
    var address = sockaddr_in()
    address.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    address.sin_family = sa_family_t(AF_INET)
    address.sin_port = port.bigEndian
    address.sin_addr.s_addr = inet_addr("127.0.0.1")
    let started = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.connect(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) }
    }
    if started != 0 {
      guard errno == EINPROGRESS else { throw TransportError(text: lastError()) }
      try socket.wait(POLLOUT, deadline)
      var failure: Int32 = 0
      var size = socklen_t(MemoryLayout<Int32>.size)
      getsockopt(fd, SOL_SOCKET, SO_ERROR, &failure, &size)
      guard failure == 0 else { throw TransportError(text: String(cString: strerror(failure))) }
    }
    return socket
  }

  func abort() {
    lock.lock()
    defer { lock.unlock() }
    aborted = true
    if fd >= 0 { shutdown(fd, SHUT_RDWR) }
  }

  func close() {
    lock.lock()
    defer { lock.unlock() }
    if fd >= 0 { Darwin.close(fd) }
    fd = -1
  }

  func write(_ bytes: [UInt8], deadline: Date?) throws {
    var sent = 0
    while sent < bytes.count {
      let n = bytes.withUnsafeBytes { Darwin.write(fd, $0.baseAddress! + sent, bytes.count - sent) }
      if n >= 0 { sent += n } else { try again(POLLOUT, deadline) }
    }
  }

  func read(_ limit: Int, deadline: Date?) throws -> [UInt8] {
    while true {
      var failure: Int32 = 0
      var count = 0
      let chunk = [UInt8](unsafeUninitializedCapacity: limit) { buffer, filled in
        count = Darwin.read(fd, buffer.baseAddress, limit)
        failure = errno
        filled = max(0, count)
      }
      if count >= 0 { return chunk }
      errno = failure
      try again(POLLIN, deadline)
    }
  }

  private func again(_ event: Int32, _ deadline: Date?) throws {
    if errno == EINTR { return }
    guard errno == EAGAIN else { throw TransportError(text: lastError()) }
    try wait(event, deadline)
  }

  private func wait(_ event: Int32, _ deadline: Date?) throws {
    while true {
      var item = pollfd(fd: fd, events: Int16(event), revents: 0)
      let left = deadline.map { Int32(max(0, min($0.timeIntervalSinceNow * 1000, 1e9)).rounded(.up)) } ?? -1
      let ready = poll(&item, 1, left)
      if ready > 0 { return }
      if ready == 0 { throw TransportError(text: "the time limit ended") }
      guard errno == EINTR else { throw TransportError(text: lastError()) }
    }
  }
}

private func lastError() -> String { String(cString: strerror(errno)) }

final class HTTPResponse {
  private static let headLimit = 64 * 1024
  private static let chunkSize = 64 * 1024

  private enum Framing { case length(Int), chunked, untilClose }

  private(set) var status = 0
  private var headers: [String: String] = [:]
  private let socket: Socket
  private let deadline: Date?
  private var buffer: [UInt8] = []
  private var at = 0
  private var framing = Framing.untilClose
  private var ended = false

  init(socket: Socket, deadline: Date?) throws {
    self.socket = socket
    self.deadline = deadline
    repeat { try readHead() } while (100..<200).contains(status)
    if status == 204 || status == 304 { framing = .length(0) }
  }

  subscript(name: String) -> String? { headers[name] }

  var mediaType: String {
    let value = headers["content-type"] ?? ""
    return value.prefix { $0 != ";" }.trimmingCharacters(in: .whitespaces).lowercased()
  }

  var retryAfter: TimeInterval { self["retry-after"].flatMap { UInt32($0) }.map(TimeInterval.init) ?? 0 }

  private func readHead() throws {
    headers = [:]
    var budget = HTTPResponse.headLimit
    let parts = try readLine(&budget).split(separator: " ", maxSplits: 2)
    guard parts.count >= 2, parts[0].hasPrefix("HTTP/1."), let code = Int(parts[1]) else {
      throw TransportError(text: "the answer is not HTTP")
    }
    status = code
    while true {
      let line = try readLine(&budget)
      if line.isEmpty { break }
      guard let colon = line.firstIndex(of: ":") else { throw TransportError(text: "the answer has a bad header") }
      headers[line[..<colon].lowercased()] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
    }
    if headers["transfer-encoding"]?.lowercased().hasSuffix("chunked") == true {
      framing = .chunked
    } else if let text = headers["content-length"] {
      guard let length = Int(text), length >= 0 else { throw TransportError(text: "the answer has a bad length") }
      framing = .length(length)
    }
  }

  func next() throws -> [UInt8]? {
    if ended { return nil }
    switch framing {
    case .untilClose:
      let piece = try take(HTTPResponse.chunkSize)
      ended = piece.isEmpty
      return ended ? nil : piece
    case .length(let left):
      if left == 0 {
        ended = true
        return nil
      }
      let piece = try takeSome(left)
      framing = .length(left - piece.count)
      return piece
    case .chunked:
      return try nextChunk()
    }
  }

  private var chunkLeft = 0

  private func nextChunk() throws -> [UInt8]? {
    var budget = HTTPResponse.headLimit
    if chunkLeft == 0 {
      let size = try readLine(&budget).prefix { $0 != ";" }.trimmingCharacters(in: .whitespaces)
      guard let length = Int(size, radix: 16), length >= 0 else { throw TransportError(text: "the answer has a bad chunk") }
      if length == 0 {
        while try !readLine(&budget).isEmpty {}
        ended = true
        return nil
      }
      chunkLeft = length
    }
    let piece = try takeSome(chunkLeft)
    chunkLeft -= piece.count
    if chunkLeft == 0, try !readLine(&budget).isEmpty { throw TransportError(text: "the answer has a bad chunk") }
    return piece
  }

  func body(limit: Int = .max) throws -> [UInt8] {
    var out: [UInt8] = []
    while let piece = try next() {
      guard out.count + piece.count <= limit else { throw TransportError(text: "the body is larger than \(limit) bytes") }
      out += piece
    }
    return out
  }

  private func takeSome(_ limit: Int) throws -> [UInt8] {
    let piece = try take(min(limit, HTTPResponse.chunkSize))
    guard !piece.isEmpty else { throw TransportError(text: "the answer was cut") }
    return piece
  }

  private func take(_ limit: Int) throws -> [UInt8] {
    if at == buffer.count {
      buffer = try socket.read(HTTPResponse.chunkSize, deadline: deadline)
      at = 0
    }
    let end = min(buffer.count, at + limit)
    defer { at = end }
    return Array(buffer[at..<end])
  }

  private func readLine(_ budget: inout Int) throws -> String {
    var line: [UInt8] = []
    while true {
      guard let byte = try take(1).first else { throw TransportError(text: "the answer was cut") }
      budget -= 1
      guard budget > 0 else { throw TransportError(text: "the head of the answer is too large") }
      if byte == UInt8(ascii: "\n") { break }
      line.append(byte)
    }
    if line.last == UInt8(ascii: "\r") { line.removeLast() }
    return String(decoding: line, as: UTF8.self)
  }
}

struct EventStream {
  private var line: [UInt8] = []
  private var data: [UInt8]?
  private var event = ""

  mutating func feed(_ bytes: [UInt8], _ emit: ([UInt8]) -> Void) {
    var rest = bytes[...]
    while let end = rest.firstIndex(of: UInt8(ascii: "\n")) {
      line += rest[..<end]
      rest = rest[(end + 1)...]
      if line.last == UInt8(ascii: "\r") { line.removeLast() }
      finishLine(emit)
      line = []
    }
    line += rest
  }

  private mutating func finishLine(_ emit: ([UInt8]) -> Void) {
    if line.isEmpty {
      if let data, event.isEmpty || event == "message" { emit(data) }
      data = nil
      event = ""
      return
    }
    let colon = line.firstIndex(of: UInt8(ascii: ":")) ?? line.count
    var value = line[min(colon + 1, line.count)...]
    if value.first == 0x20 { value = value.dropFirst() }
    switch String(decoding: line[..<colon], as: UTF8.self) {
    case "data": data = data.map { $0 + [UInt8(ascii: "\n")] + value } ?? Array(value)
    case "event": event = String(decoding: value, as: UTF8.self)
    default: break
    }
  }
}
