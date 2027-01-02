import Foundation

struct RequestID: Hashable {
  let key: String
  let raw: [UInt8]

  init?(_ json: JSONText?) {
    guard let json else { return nil }
    if json.kind == .string {
      key = "s" + (json.string ?? String(decoding: json.raw, as: UTF8.self))
    } else if let number = json.number {
      let text = String(decoding: json.raw, as: UTF8.self)
      key = "n" + (Int64(text).map(String.init) ?? Int64(exactly: number).map(String.init) ?? String(number))
    } else {
      return nil
    }
    raw = Array(json.raw)
  }

  static func == (a: RequestID, b: RequestID) -> Bool { a.key == b.key }
  func hash(into hasher: inout Hasher) { hasher.combine(key) }
}

struct Request {
  let id: RequestID
  let method: String
}

struct Outgoing {
  static let modernRevision = "2026-07-28"
  private static let versionKey = "io.modelcontextprotocol/protocolVersion"
  private static let nameFields = [
    "tools/call": "name", "prompts/get": "name", "resources/read": "uri",
    "tasks/get": "taskId", "tasks/update": "taskId", "tasks/cancel": "taskId",
  ]

  let bytes: [UInt8]
  let json: JSONText
  let requests: [Request]

  init(bytes: [UInt8], json: JSONText) {
    self.bytes = bytes
    self.json = json
    requests = (json.kind == .array ? json.elements : [json]).compactMap { item in
      guard let method = item["method"]?.string, let id = RequestID(item["id"]) else { return nil }
      return Request(id: id, method: method)
    }
  }

  var cancels: RequestID? {
    json["method"]?.string == "notifications/cancelled" ? RequestID(json["params"]?["requestId"]) : nil
  }

  func headers(negotiated: String) -> [(String, String)] {
    var out = [("accept", "application/json, text/event-stream")]
    if json.kind == .object, let request = requests.first, let version = json["params"]?["_meta"]?[Outgoing.versionKey]?.string {
      out += [("mcp-protocol-version", version), ("mcp-method", request.method)]
      if let field = Outgoing.nameFields[request.method], let name = json["params"]?[field]?.string {
        out.append(("mcp-name", Outgoing.encoded(name)))
      }
    } else if !negotiated.isEmpty {
      out.append(("mcp-protocol-version", negotiated))
    }
    return out
  }

  private static func encoded(_ value: String) -> String {
    let edges = CharacterSet.whitespacesAndNewlines
    let plain = !value.isEmpty && isHeaderSafe(value) && value.trimmingCharacters(in: edges) == value
      && !(value.hasPrefix("=?base64?") && value.hasSuffix("?="))
    return plain ? value : "=?base64?\(Data(value.utf8).base64EncodedString())?="
  }
}
