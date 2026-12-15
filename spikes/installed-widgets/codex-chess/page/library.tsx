import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { defineComponent, type McpClientLike } from '@openuidev/react-lang'
import type { ChildProps } from '@berberine/widget-kit'
import { z } from 'zod'
import { observeMove, unlockSound } from './move-sound.ts'
import { widgetLibrary } from '@berberine/shell/library'

export const ChessTools = createContext<ChildProps['root']['toolProvider']>(null)

const pieceType = z.enum(['p', 'n', 'b', 'r', 'q', 'k'])
const pieceNames = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const glyphs = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' }
const glyph = (code: string) => glyphs[pieceType.parse(code[1])]
const promotion = z.enum(['q', 'r', 'b', 'n'])
const legalMove = z.object({ from: z.string(), to: z.string(), promotion: promotion.nullable() })
const stateSchema = z.object({
  pieces: z.array(z.string()).length(64),
  turn: z.enum(['w', 'b']),
  outcome: z.string().nullable(),
  ply: z.number(),
  history: z.array(z.string()),
  frames: z.array(z.string()).optional(),
  squares: z.array(z.string()).optional(),
  check: z.boolean(),
  last: z.object({ from: z.string(), to: z.string() }).nullable(),
  legal: z.array(legalMove),
})
type BoardState = z.infer<typeof stateSchema>
type Move = z.infer<typeof legalMove>

function isClient(tools: NonNullable<ChildProps['root']['toolProvider']>): tools is McpClientLike {
  return typeof (tools as Partial<McpClientLike>).callTool === 'function'
}

function squareName(index: number) {
  return 'abcdefgh'[index % 8] + (8 - Math.floor(index / 8))
}

function premoveTargets(from: string, pieces: string[]) {
  const index = pieces.findIndex((_piece, at) => squareName(at) === from)
  const piece = pieces[index]
  if (!piece) return []
  const file = index % 8
  const row = Math.floor(index / 8)
  const targets: string[] = []
  const add = (toFile: number, toRow: number) => {
    if (toFile >= 0 && toFile < 8 && toRow >= 0 && toRow < 8) targets.push(squareName(toRow * 8 + toFile))
  }
  const ray = (fileStep: number, rowStep: number) => {
    for (let step = 1; step < 8; step += 1) add(file + fileStep * step, row + rowStep * step)
  }
  const kind = piece[1]
  if (kind === 'p') {
    add(file, row - 1)
    if (row === 6) add(file, row - 2)
    add(file - 1, row - 1)
    add(file + 1, row - 1)
  }
  if (kind === 'n') {
    for (const [fileStep, rowStep] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]] as const) add(file + fileStep, row + rowStep)
  }
  if (kind === 'k') {
    for (const [fileStep, rowStep] of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const) add(file + fileStep, row + rowStep)
    if (from === 'e1') targets.push('g1', 'c1')
  }
  if (kind === 'b' || kind === 'q') { ray(1, 1); ray(1, -1); ray(-1, 1); ray(-1, -1) }
  if (kind === 'r' || kind === 'q') { ray(1, 0); ray(-1, 0); ray(0, 1); ray(0, -1) }
  return targets
}

const promotionOrder = ['q', 'n', 'r', 'b'] as const

function describePiece(code: string) {
  if (!code) return 'empty'
  const color = code[0] === 'w' ? 'White' : 'Black'
  return color + ' ' + pieceNames[pieceType.parse(code[1])]
}

function piecesAt(placement: string) {
  const pieces: string[] = []
  for (const mark of placement) {
    if (mark === '/') continue
    if (mark >= '1' && mark <= '8') pieces.push(...Array<string>(Number(mark)).fill(''))
    else pieces.push((mark === mark.toUpperCase() ? 'w' : 'b') + mark.toLowerCase())
  }
  return pieces
}

function Board({ view }: { view: BoardState }) {
  const tools = useContext(ChessTools)
  const busy = useRef(false)
  const [selection, setSelection] = useState<string | null>(null)
  const [premove, setPremove] = useState<{ from: string, to: string } | null>(null)
  const [promotionMoves, setPromotionMoves] = useState<Move[]>([])
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  const [reviewPly, setReviewPly] = useState<number | null>(null)
  const reviewing = reviewPly !== null && reviewPly < view.ply && !!view.frames
  const shownPly = reviewing ? reviewPly : view.ply
  const placement = reviewing ? view.frames?.[shownPly] : undefined
  const pieces = placement ? piecesAt(placement) : view.pieces
  const trace = view.squares?.[shownPly - 1]
  const lastMove = reviewing ? { from: trace?.slice(0, 2), to: trace?.slice(2) } : view.last
  const loaded = !!view.frames
  useEffect(() => {
    if (loaded) observeMove(view.ply)
  }, [loaded, view.ply])

  function navigate(target: number) {
    if (!loaded || waiting) return
    setReviewPly(target >= view.ply ? null : Math.max(0, target))
    setSelection(null)
    setPremove(null)
    setPromotionMoves([])
    setError('')
  }

  const live = !reviewing && !view.outcome && !waiting
  const canMove = live && view.turn === 'w'
  const canPremove = live && view.turn === 'b'
  const selected = live && selection && view.pieces.some((piece, at) => squareName(at) === selection && piece.startsWith('w')) ? selection : null
  const choices: Move[] = !selected ? []
    : canMove ? view.legal.filter((move) => move.from === selected)
    : canPremove ? premoveTargets(selected, view.pieces).map((to) => ({ from: selected, to, promotion: null }))
    : []
  const shownPremove = reviewing ? null : premove
  const promotionChoices = promotionOrder.flatMap((kind) => promotionMoves.filter((move) => move.promotion === kind))
  const promotionFile = promotionChoices[0] ? 'abcdefgh'.indexOf(promotionChoices[0].to.charAt(0)) : 0
  const status = reviewing ? (shownPly ? 'Reviewing move ' + Math.ceil(shownPly / 2) : 'Starting position') : view.outcome ?? (view.turn === 'b' ? 'Codex to move' : view.check ? 'White to move · in check' : 'White to move')
  const fullMove = Math.ceil(shownPly / 2)
  const lastPair = shownPly ? fullMove + '. ' + view.history.slice((fullMove - 1) * 2, shownPly).join('  ') : ''

  async function submit(move: Move, queued = false) {
    if ((!canMove && !queued) || busy.current || !tools) return
    busy.current = true
    setWaiting(true)
    setError('')
    try {
      const args = { from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}), ply: view.ply }
      if (isClient(tools)) {
        const answer = await tools.callTool({ name: 'play_white', arguments: args })
        if (answer.isError) throw new Error(answer.content[0]?.text ?? 'Could not play that move.')
      } else {
        const handler = tools.play_white
        if (!handler) throw new Error('The game is disconnected.')
        await handler(args)
      }
      setSelection(null)
      setPromotionMoves([])
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not play that move.')
    } finally {
      busy.current = false
      setWaiting(false)
    }
  }

  useEffect(() => {
    if (!premove || view.turn !== 'w') return
    setPremove(null)
    if (view.outcome) return
    const moves = view.legal.filter((move) => move.from === premove.from && move.to === premove.to)
    const move = moves.find((candidate) => candidate.promotion === 'q') ?? moves[0]
    if (move) void submit(move, true)
  }, [premove, view.turn, view.ply])

  function selectSquare(square: string, piece: string) {
    if (!canMove && !canPremove) return
    setPromotionMoves([])
    setError('')
    if (canPremove) {
      if (premove) setPremove(null)
      if (!premove && selected && selected !== square && choices.some((move) => move.to === square)) {
        setPremove({ from: selected, to: square })
        setSelection(null)
        return
      }
      setSelection(piece.startsWith('w') && square !== selected ? square : null)
      return
    }
    const moves = choices.filter((move) => move.to === square)
    if (moves.length > 1) {
      setPromotionMoves(moves)
      return
    }
    const [move] = moves
    if (move) {
      void submit(move)
      return
    }
    setSelection(piece.startsWith('w') && square !== selected ? square : null)
  }

  return (
    <section className="chess" aria-label="Chess with Codex"
      onClickCapture={unlockSound}
      onKeyDownCapture={(event) => {
        unlockSound()
        if (event.altKey || event.ctrlKey || event.metaKey) return
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          navigate(shownPly + (event.key === 'ArrowLeft' ? -1 : 1))
        }
      }}>
      <header className="chess-heading">
        <h1>Chess with Codex</h1>
        <span>White · Claude <i aria-hidden="true"></i> Black · Codex</span>
      </header>
      <div className="chess-status" aria-live="polite">
        <span>{waiting ? 'Playing move…' : status}</span>
        {lastPair && <span className="chess-notation">{lastPair}</span>}
      </div>
      <div className="chess-board" aria-label="Chessboard" role="group">
        {pieces.map((piece, index) => {
          const square = squareName(index)
          const target = choices.some((move) => move.to === square)
          const last = lastMove?.from === square || lastMove?.to === square
          const queued = shownPremove?.from === square || shownPremove?.to === square
          const dark = (Math.floor(index / 8) + (index % 8)) % 2 === 1
          return (
            <button
              type="button" key={square} className={'chess-square ' + (dark ? 'chess-dark' : 'chess-light')}
              data-last={last} data-premove={queued} data-target={target} data-occupied={!!piece}
              aria-pressed={selected === square} aria-disabled={!canMove && !canPremove}
              aria-label={square + ', ' + describePiece(piece) + (target ? ', legal destination' : '') + (queued ? ', premove' : '')}
              onClick={() => selectSquare(square, piece)}
            >
              {piece && <span className={'chess-piece ' + (piece.startsWith('w') ? 'chess-white' : 'chess-black')} aria-hidden="true">{glyph(piece)}</span>}
              {index % 8 === 0 && <span className="chess-rank" aria-hidden="true">{square[1]}</span>}
              {index >= 56 && <span className="chess-file" aria-hidden="true">{square[0]}</span>}
            </button>
          )
        })}
        {canMove && selected && promotionChoices.length > 0 && (
          <div className="chess-promotion" role="group" aria-label="Promote pawn" onClick={() => setPromotionMoves([])}>
            <div className="chess-promotion-menu" style={{ left: promotionFile * 12.5 + '%' }}>
              {promotionChoices.map((move) => move.promotion && (
                <button key={move.promotion} type="button" aria-label={'Promote to ' + pieceNames[move.promotion]}
                  onClick={(event) => { event.stopPropagation(); void submit(move) }}>
                  <span className="chess-piece chess-white" aria-hidden="true">{glyphs[move.promotion]}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <nav className="chess-history" aria-label="Move history">
        <button type="button" aria-label="Previous move" disabled={waiting || !loaded || shownPly === 0}
          onClick={() => navigate(shownPly - 1)}><span aria-hidden="true">←</span></button>
        <button type="button" aria-label="Next move" disabled={waiting || !reviewing}
          onClick={() => navigate(shownPly + 1)}><span aria-hidden="true">→</span></button>
        <button type="button" disabled={waiting || !reviewing} onClick={() => navigate(view.ply)}>Live</button>
      </nav>
      <p className="chess-help">{reviewing ? 'Viewing history · Select Live to resume.' : view.outcome ? 'Game over' : promotionChoices.length > 0 ? 'Choose a piece to promote to.' : premove ? 'Premove set · click the board to cancel.' : view.turn === 'b' ? 'Say “your turn” in the Codex chat · you can premove.' : 'Choose a piece, then a highlighted square.'}</p>
      {error && <p className="chess-error" role="alert">{error}</p>}
    </section>
  )
}

const ChessBoard = defineComponent({
  name: 'ChessBoard',
  description: 'Interactive board for a shared chess game.',
  props: z.object({ board: z.string() }),
  component: ({ props }) => <Board view={stateSchema.parse(JSON.parse(props.board))} />,
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: ChessBoard, slots: ['Card.children'] }] },
})
