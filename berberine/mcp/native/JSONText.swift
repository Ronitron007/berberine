import Foundation

enum JSONKind { case object, array, string, number, literal }

struct JSONText {
  let bytes: [UInt8]
  let range: Range<Int>

  init?(_ bytes: [UInt8]) {
    var scanner = JSONScanner(bytes: bytes)
    scanner.skipSpace()
    let start = scanner.at
    guard scanner.value() else { return nil }
    let end = scanner.at
    scanner.skipSpace()
    guard scanner.at == bytes.count else { return nil }
    self.init(bytes: bytes, range: start..<end)
  }

  private init(bytes: [UInt8], range: Range<Int>) {
    self.bytes = bytes
    self.range = range
  }

  var raw: ArraySlice<UInt8> { bytes[range] }

  var kind: JSONKind {
    switch bytes[range.lowerBound] {
    case UInt8(ascii: "{"): return .object
    case UInt8(ascii: "["): return .array
    case UInt8(ascii: "\""): return .string
    case UInt8(ascii: "-"), UInt8(ascii: "0")...UInt8(ascii: "9"): return .number
    default: return .literal
    }
  }

  var isNull: Bool { raw.first == UInt8(ascii: "n") }

  var string: String? {
    guard kind == .string else { return nil }
    var units: [UInt16] = []
    var out = ""
    var plain = range.lowerBound + 1
    var i = plain
    let end = range.upperBound - 1
    func flush(_ to: Int) {
      if plain == to { return }
      if !units.isEmpty { out += String(decoding: units, as: UTF16.self) }
      units = []
      out += String(decoding: bytes[plain..<to], as: UTF8.self)
    }
    while i < end {
      guard bytes[i] == UInt8(ascii: "\\") else {
        i += 1
        continue
      }
      flush(i)
      let code = bytes[i + 1]
      if code == UInt8(ascii: "u") {
        units.append(UInt16(String(decoding: bytes[(i + 2)..<(i + 6)], as: UTF8.self), radix: 16) ?? 0xfffd)
        i += 6
      } else {
        units.append(JSONText.escapes[code] ?? UInt16(code))
        i += 2
      }
      plain = i
    }
    flush(end)
    return units.isEmpty ? out : out + String(decoding: units, as: UTF16.self)
  }

  private static let escapes: [UInt8: UInt16] = [
    UInt8(ascii: "b"): 8, UInt8(ascii: "f"): 12, UInt8(ascii: "n"): 10, UInt8(ascii: "r"): 13, UInt8(ascii: "t"): 9,
  ]

  var number: Double? {
    kind == .number ? Double(String(decoding: raw, as: UTF8.self)) : nil
  }

  var elements: [JSONText] {
    guard kind == .array else { return [] }
    var out: [JSONText] = []
    var scanner = JSONScanner(bytes: bytes, at: range.lowerBound + 1)
    scanner.skipSpace()
    while bytes[scanner.at] != UInt8(ascii: "]") {
      out.append(item(&scanner))
      scanner.skipSeparator()
    }
    return out
  }

  subscript(key: String) -> JSONText? {
    guard kind == .object else { return nil }
    var found: JSONText?
    let plain = Array("\"\(key)\"".utf8)
    var scanner = JSONScanner(bytes: bytes, at: range.lowerBound + 1)
    scanner.skipSpace()
    while bytes[scanner.at] != UInt8(ascii: "}") {
      let name = item(&scanner)
      scanner.skipSeparator()
      let value = item(&scanner)
      scanner.skipSeparator()
      if name.raw.elementsEqual(plain) || (name.raw.contains(UInt8(ascii: "\\")) && name.string == key) { found = value }
    }
    return found
  }

  private func item(_ scanner: inout JSONScanner) -> JSONText {
    let start = scanner.at
    _ = scanner.value()
    return JSONText(bytes: bytes, range: start..<scanner.at)
  }

  var oneLine: [UInt8] {
    raw.map { $0 == UInt8(ascii: "\n") || $0 == UInt8(ascii: "\r") ? UInt8(ascii: " ") : $0 }
  }
}

struct JSONScanner {
  let bytes: [UInt8]
  var at = 0

  private var byte: UInt8 { at < bytes.count ? bytes[at] : 0 }

  mutating func skipSpace() {
    while at < bytes.count, bytes[at] == 0x20 || (0x09...0x0a).contains(bytes[at]) || bytes[at] == 0x0d { at += 1 }
  }

  mutating func skipSeparator() {
    skipSpace()
    if byte == UInt8(ascii: ",") || byte == UInt8(ascii: ":") { at += 1 }
    skipSpace()
  }

  mutating func value() -> Bool {
    var open: [UInt8] = []
    while true {
      skipSpace()
      if byte == UInt8(ascii: "{") || byte == UInt8(ascii: "[") {
        let close = byte + 2
        at += 1
        skipSpace()
        if byte != close {
          open.append(close)
          if close == UInt8(ascii: "}"), !name() { return false }
          continue
        }
        at += 1
      } else if !scalar() {
        return false
      }
      while true {
        guard let close = open.last else { return true }
        skipSpace()
        if byte == close {
          at += 1
          open.removeLast()
          continue
        }
        guard byte == UInt8(ascii: ",") else { return false }
        at += 1
        skipSpace()
        if close == UInt8(ascii: "}"), !name() { return false }
        break
      }
    }
  }

  private mutating func name() -> Bool {
    guard text() else { return false }
    skipSpace()
    guard byte == UInt8(ascii: ":") else { return false }
    at += 1
    return true
  }

  private mutating func scalar() -> Bool {
    switch byte {
    case UInt8(ascii: "\""): return text()
    case UInt8(ascii: "t"): return word("true")
    case UInt8(ascii: "f"): return word("false")
    case UInt8(ascii: "n"): return word("null")
    default: return digits()
    }
  }

  private mutating func word(_ word: StaticString) -> Bool {
    let end = at + word.utf8CodeUnitCount
    guard end <= bytes.count else { return false }
    for i in 0..<word.utf8CodeUnitCount where bytes[at + i] != word.utf8Start[i] { return false }
    at = end
    return true
  }

  private mutating func text() -> Bool {
    guard byte == UInt8(ascii: "\"") else { return false }
    at += 1
    while at < bytes.count {
      let c = bytes[at]
      at += 1
      if c == UInt8(ascii: "\"") { return true }
      if c < 0x20 { return false }
      guard c == UInt8(ascii: "\\") else { continue }
      switch byte {
      case UInt8(ascii: "\""), UInt8(ascii: "\\"), UInt8(ascii: "/"), UInt8(ascii: "b"), UInt8(ascii: "f"),
        UInt8(ascii: "n"), UInt8(ascii: "r"), UInt8(ascii: "t"): at += 1
      case UInt8(ascii: "u"):
        guard at + 5 <= bytes.count, bytes[(at + 1)..<(at + 5)].allSatisfy(isHex) else { return false }
        at += 5
      default: return false
      }
    }
    return false
  }

  private mutating func digits() -> Bool {
    if byte == UInt8(ascii: "-") { at += 1 }
    if byte == UInt8(ascii: "0") { at += 1 } else if !run() { return false }
    if byte == UInt8(ascii: ".") {
      at += 1
      if !run() { return false }
    }
    if byte == UInt8(ascii: "e") || byte == UInt8(ascii: "E") {
      at += 1
      if byte == UInt8(ascii: "+") || byte == UInt8(ascii: "-") { at += 1 }
      if !run() { return false }
    }
    return true
  }

  private mutating func run() -> Bool {
    let start = at
    while (UInt8(ascii: "0")...UInt8(ascii: "9")).contains(byte) { at += 1 }
    return at > start
  }
}

func isHex(_ c: UInt8) -> Bool {
  (0x30...0x39).contains(c) || (0x41...0x46).contains(c) || (0x61...0x66).contains(c)
}

func quoted(_ text: String) -> String {
  var out = "\""
  for scalar in text.unicodeScalars {
    switch scalar {
    case "\"": out += "\\\""
    case "\\": out += "\\\\"
    case "\u{0}"..<" ": out += String(format: "\\u%04x", scalar.value)
    default: out.unicodeScalars.append(scalar)
    }
  }
  return out + "\""
}
