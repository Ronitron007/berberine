import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'
import { Chess, DEFAULT_POSITION, SQUARES, type Color } from './chess.mjs'

const slug = 'codex-chess'
const title = 'Chess with Codex'
const resignationColor = z.enum(['black', 'white'])

interface State {
  moves: string[]
  resigned?: z.infer<typeof resignationColor>
}

const initialState: State = { moves: [] }

const square = z.enum(SQUARES)
const promotion = z.enum(['q', 'r', 'b', 'n'])
const moveArgs = z.object({
  from: square,
  to: square,
  promotion: promotion.optional(),
  ply: z.number().int().nonnegative(),
})

function replay(state: State): Chess {
  const game = new Chess()
  for (const move of state.moves) game.move(move)
  return game
}

function snapshot(state: State) {
  const game = replay(state)
  const turn = game.turn()
  const history = game.history({ verbose: true })
  const last = history.at(-1)
  const draw = game.isStalemate() ? 'Stalemate'
    : game.isInsufficientMaterial() ? 'Draw by insufficient material'
    : game.isThreefoldRepetition() ? 'Draw by repetition'
    : game.isDrawByFiftyMoves() ? 'Draw by the fifty-move rule'
    : null
  const outcome = state.resigned
    ? state.resigned === 'black' ? 'Black resigned · White wins' : 'White resigned · Black wins'
    : game.isCheckmate() ? (turn === 'w' ? 'Black wins by checkmate' : 'White wins by checkmate') : draw
  const legal = outcome ? [] : game.moves({ verbose: true }).map(({ from, to, promotion }) => ({
    from, to, promotion: promotion ?? null,
  }))
  return {
    turn, outcome, legal, ply: state.moves.length, fen: game.fen(),
    frames: [DEFAULT_POSITION.split(' ')[0], ...history.map((move) => move.after.split(' ')[0])],
    squares: history.map(({ from, to }) => from + to),
    history: history.map(({ san }) => san),
    last: last ? { from: last.from, to: last.to } : null,
    check: game.isCheck(),
    pieces: game.board().flat().map((piece) => piece ? piece.color + piece.type : ''),
  }
}

function play(state: State, args: z.infer<typeof moveArgs>, color: Color): State {
  if (state.moves.length !== args.ply) throw new Error('The board changed. Choose your move again.')
  const game = replay(state)
  if (state.resigned || game.isGameOver()) throw new Error('The game has ended.')
  if (game.turn() !== color) throw new Error('Wait for the other player to move.')
  const move = game.moves({ verbose: true }).find((candidate) =>
    candidate.from === args.from && candidate.to === args.to && candidate.promotion === args.promotion)
  if (!move) throw new Error('That move is illegal.')
  return { moves: [...state.moves, move.lan] }
}

const { frames: _initialFrames, squares: _initialSquares, ...initialBoard } = snapshot(initialState)
const fallback = JSON.stringify({ board: JSON.stringify(initialBoard) })
const program = `root = Card([ChessBoard(g.board)])
g = Query("get", {}, ${fallback})
`

export const name = 'widget-' + slug
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug, title, catalog: 'codex-chess@1', program, initialState,
    window: { layer: 'normal', width: 424, height: 551, resizable: true },
    actions: [
      {
        name: 'get', kind: 'query',
        handler: (_args, w) => {
          const view = snapshot(w.state)
          const { pieces: _pieces, frames: _frames, squares: _squares, ...position } = view
          return { board: JSON.stringify(view), ...position }
        },
      },
      {
        name: 'resign', kind: 'mutation', args: z.object({ color: resignationColor }),
        handler: ({ color }, w) => w.update((state) => {
          if (state.resigned || replay(state).isGameOver()) throw new Error('The game has ended.')
          return { ...state, resigned: color }
        }),
      },
      {
        name: 'reset', kind: 'mutation',
        handler: (_args, w) => w.update(() => ({ moves: [] })),
      },
      {
        name: 'play_white', kind: 'mutation', args: moveArgs,
        handler: (args, w) => w.update((state) => play(state, args, 'w')),
      },
      {
        name: 'play_black', kind: 'mutation', args: moveArgs,
        handler: (args, w) => w.update((state) => play(state, args, 'b')),
      },
    ],
  })
}
