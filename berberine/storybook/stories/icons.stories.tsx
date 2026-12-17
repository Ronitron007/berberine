import type { Meta, StoryObj } from '@storybook/react-vite'
import { AlertTriangle, Archive, ArrowLeft, ArrowRight, Bell, Calendar, Check, ChevronDown, Clock, Copy, Download, ExternalLink, Eye, File, Folder, Heart, Home, Image, Info, Link, List, Lock, MessageSquare, Mic, Minus, Moon, Music, Pause, Pencil, Pin, Play, Plus, RefreshCw, Search, Send, Settings, Star, Sun, Trash2, User, X, Zap } from '@berberine/shell/ui/icons.tsx'

const icons = { AlertTriangle, Archive, ArrowLeft, ArrowRight, Bell, Calendar, Check, ChevronDown, Clock, Copy, Download, ExternalLink, Eye, File, Folder, Heart, Home, Image, Info, Link, List, Lock, MessageSquare, Mic, Minus, Moon, Music, Pause, Pencil, Pin, Play, Plus, RefreshCw, Search, Send, Settings, Star, Sun, Trash2, User, X, Zap }

/** Some of the Lucide icons. Each one of the set has the same import path. */
export default { title: 'Facts/Icons' } satisfies Meta
type Story = StoryObj

export const Some: Story = { render: () => (
  <div className="grid grid-cols-4 gap-2">
    {Object.entries(icons).map(([name, Icon]) => (
      <div key={name} className="flex min-w-0 flex-col items-center gap-1 rounded-sm border border-input p-2">
        <Icon className="size-4" />
        <span className="w-full truncate text-center text-[10px] text-muted-foreground" title={name}>{name}</span>
      </div>
    ))}
  </div>
) }
