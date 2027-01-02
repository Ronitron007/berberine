import CryptoKit
import Foundation

enum Reason: String {
  case notRunning = "not-running"
  case proofFailed = "proof-failed"
  case outcomeUnknown = "outcome-unknown"
  case badAnswer = "bad-answer"

  var code: Int {
    switch self {
    case .notRunning: return -32000
    case .proofFailed: return -32001
    case .outcomeUnknown: return -32002
    case .badAnswer: return -32003
    }
  }

  func text(port: UInt16?) -> String {
    switch self {
    case .notRunning: return "berberine is not running or is still starting. Start berberine, then try again."
    case .proofFailed: return "The server on port \(port ?? 0) failed the berberine proof check. No MCP message was sent to it."
    case .outcomeUnknown: return "The connection to berberine dropped after the request was sent. The request may have run."
    case .badAnswer: return "berberine gave no usable answer to this request."
    }
  }
}

struct Failure: Error {
  let reason: Reason
  let text: String
  var port: UInt16?
  var detail: String?
}

struct Retry: Error {
  let wait: TimeInterval
  let text: String
}

struct Binding {
  let port: UInt16
  let token: String
  let nonce: String
  let generation: Int
}

struct PortFile {
  let port: UInt16
  let nonce: String
  let bytes: Data

  init?(path: String) {
    guard let bytes = FileManager.default.contents(atPath: path), let json = JSONText([UInt8](bytes)),
      let port = json["port"]?.number.flatMap({ UInt16(exactly: $0) }), port > 0,
      let nonce = json["nonce"]?.string, !nonce.isEmpty
    else { return nil }
    self.port = port
    self.nonce = nonce
    self.bytes = bytes
  }
}

func proofMatches(nonce: String, challenge: String, proof: String) -> Bool {
  let hex = Array(proof.utf8)
  guard hex.count == 64, hex.allSatisfy({ isHex($0) && !(0x41...0x46).contains($0) }) else { return false }
  let code = stride(from: 0, to: 64, by: 2).compactMap { UInt8(String(decoding: hex[$0..<($0 + 2)], as: UTF8.self), radix: 16) }
  return HMAC<SHA256>.isValidAuthenticationCode(code, authenticating: Data(challenge.utf8), using: SymmetricKey(data: Data(nonce.utf8)))
}

func isHeaderSafe(_ value: String) -> Bool {
  value.utf8.allSatisfy { $0 == 0x09 || (0x20...0x7e).contains($0) }
}

func postHead(port: UInt16, path: String, headers: [(String, String)], length: Int) -> [UInt8] {
  var head = "POST \(path) HTTP/1.1\r\nhost: 127.0.0.1:\(port)\r\nconnection: close\r\ncontent-type: application/json\r\ncontent-length: \(length)\r\n"
  for (name, value) in headers { head += "\(name): \(value)\r\n" }
  return Array((head + "\r\n").utf8)
}

func isStarting(_ response: HTTPResponse) -> Bool {
  response.status == 503 && response["x-berberine-answer"] == "electron-main"
}

struct Handshake {
  static let timeout: TimeInterval = 5
  private static let bodyLimit = 4096

  let app: String
  let portFile: String
  let log: (String) -> Void

  func run(generation: Int, deadline: Date) throws -> Binding {
    guard var file = PortFile(path: portFile) else { throw Retry(wait: 0, text: "no valid port file at \(portFile)") }
    for attempt in 0... {
      if let token = try token(from: file, deadline: deadline) {
        return Binding(port: file.port, token: token, nonce: file.nonce, generation: generation)
      }
      guard attempt == 0, let again = PortFile(path: portFile), again.bytes != file.bytes, deadline > Date() else { break }
      file = again
    }
    log("the server on port \(file.port) failed the proof check; no MCP message was sent to it")
    throw Failure(reason: .proofFailed, text: "proof check failed on port \(file.port)", port: file.port)
  }

  private func token(from file: PortFile, deadline: Date) throws -> String? {
    let challenge = Data((0..<16).map { _ in UInt8.random(in: .min ... .max) }).base64EncodedString()
      .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    let socket: Socket
    do {
      socket = try Socket.connect(port: file.port, deadline: deadline)
    } catch let error as TransportError {
      throw Retry(wait: 0, text: "the token request to port \(file.port) failed: \(error.text)")
    }
    let response: HTTPResponse
    let body: [UInt8]
    do {
      let ask = Array("{\"agent\":\(quoted(app)),\"challenge\":\(quoted(challenge))}".utf8)
      try socket.write(postHead(port: file.port, path: "/mcp/token", headers: [], length: ask.count) + ask, deadline: deadline)
      response = try HTTPResponse(socket: socket, deadline: deadline)
      if isStarting(response) { throw Retry(wait: response.retryAfter, text: "berberine is starting (503)") }
      body = try response.body(limit: Handshake.bodyLimit)
    } catch let error as TransportError {
      throw Failure(reason: .badAnswer, text: "the token answer of port \(file.port) was cut or too large: \(error.text)")
    }
    guard response.status == 200 else { throw Failure(reason: .badAnswer, text: "the token step answered \(response.status)") }
    guard let json = JSONText(body) else { throw Failure(reason: .badAnswer, text: "the token step answered a body that is not JSON") }
    guard let token = json["token"]?.string, !token.isEmpty, isHeaderSafe(token), !token.contains(where: \.isWhitespace) else {
      throw Failure(reason: .badAnswer, text: "the token step answered no usable token")
    }
    guard let proof = json["proof"]?.string, proofMatches(nonce: file.nonce, challenge: challenge, proof: proof) else { return nil }
    return token
  }
}
