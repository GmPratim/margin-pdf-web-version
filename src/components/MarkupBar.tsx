import React from 'react';
import {
  Eraser,
  Highlighter,
  MessageSquareQuote,
  PenTool,
  Replace,
  SlidersHorizontal,
  StickyNote,
  TextCursorInput,
  Type,
} from 'lucide-react';
import {
  TOOL_META,
  type MarkStyle,
  type MarkTool,
} from '../types/margin';

interface MarkupBarProps {
  activeTool: MarkTool | null;
  inspectorOpen: boolean;
  toolStyles: Record<MarkTool, MarkStyle>;
  onSelectTool: (tool: MarkTool) => void;
  onToggleInspector: () => void;
}

const TEXT_GROUP: MarkTool[] = ['highlight', 'underline', 'strike', 'wave', 'insert', 'replace'];
const DRAW_GROUP: MarkTool[] = ['pen', 'marker', 'eraser'];
const INSERT_GROUP: MarkTool[] = ['textBox', 'note', 'callout'];

export const MarkupBar: React.FC<MarkupBarProps> = ({
  activeTool,
  inspectorOpen,
  toolStyles,
  onSelectTool,
  onToggleInspector,
}) => {
  const renderToolGlyph = (tool: MarkTool) => {
    const color = toolStyles[tool]?.color ?? TOOL_META[tool].initialStyle.color;

    if (tool === 'highlight' || tool === 'underline' || tool === 'strike' || tool === 'wave') {
      return (
        <span className="relative flex h-5 w-5 items-center justify-center font-serif text-[15px] font-semibold leading-none">
          {tool === 'highlight' && (
            <span
              style={{ backgroundColor: color }}
              className="absolute inset-x-0 inset-y-0.5 rounded-[3px] opacity-85"
            />
          )}
          <span
            className={`relative z-10 ${
              tool === 'highlight' ? 'text-slate-900' : 'text-current'
            }`}
          >
            A
          </span>
          {tool === 'underline' && (
            <span
              style={{ backgroundColor: color }}
              className="absolute bottom-0 inset-x-0.5 h-[2px] rounded-full"
            />
          )}
          {tool === 'strike' && (
            <span
              style={{ backgroundColor: color }}
              className="absolute inset-x-0.5 top-1/2 h-[2px] -translate-y-1/2 rounded-full"
            />
          )}
          {tool === 'wave' && (
            <svg
              viewBox="0 0 20 4"
              className="absolute -bottom-0.5 inset-x-0 h-[4px] w-full"
              aria-hidden="true"
            >
              <path
                d="M1 2.5 Q 3 0.5 5 2.5 T 9 2.5 T 13 2.5 T 17 2.5 T 19 2.5"
                fill="none"
                stroke={color}
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          )}
        </span>
      );
    }

    switch (tool) {
      case 'insert':
        return <TextCursorInput className="h-4 w-4" style={{ color }} />;
      case 'replace':
        return <Replace className="h-4 w-4" style={{ color }} />;
      case 'pen':
        return <PenTool className="h-4 w-4" style={{ color }} />;
      case 'marker':
        return <Highlighter className="h-4 w-4" style={{ color }} />;
      case 'eraser':
        return <Eraser className="h-4 w-4" />;
      case 'textBox':
        return <Type className="h-4 w-4" />;
      case 'note':
        return <StickyNote className="h-4 w-4" style={{ color }} />;
      case 'callout':
        return <MessageSquareQuote className="h-4 w-4" style={{ color }} />;
    }
  };

  const renderGroup = (tools: MarkTool[]) =>
    tools.map((tool) => {
      const meta = TOOL_META[tool];
      const active = activeTool === tool;
      return (
        <button
          key={tool}
          type="button"
          onClick={() => onSelectTool(tool)}
          aria-label={`${meta.label} (${meta.shortcut})`}
          aria-pressed={active}
          title={`${meta.label} (${meta.shortcut})`}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 whitespace-nowrap ${
            active
              ? 'bg-indigo-600/12 text-indigo-700 ring-1 ring-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-400/35'
              : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/10'
          }`}
        >
          {renderToolGlyph(tool)}
          <span className="hidden xl:inline">{meta.label}</span>
        </button>
      );
    });

  return (
    <div
      role="toolbar"
      aria-label="Markup tools"
      className="flex items-center justify-between gap-2 overflow-x-auto border-b border-slate-200 bg-[#F8F9FB] px-3 py-1.5 dark:border-white/[0.08] dark:bg-[#181B21]"
    >
      <div className="flex items-center gap-1">
        {renderGroup(TEXT_GROUP)}
        <div className="mx-1.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-white/10" aria-hidden="true" />
        {renderGroup(DRAW_GROUP)}
        <div className="mx-1.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-white/10" aria-hidden="true" />
        {renderGroup(INSERT_GROUP)}
      </div>

      <button
        type="button"
        onClick={onToggleInspector}
        aria-label="Toggle style inspector"
        aria-pressed={inspectorOpen}
        disabled={!activeTool}
        title="Style Inspector"
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-40 whitespace-nowrap ${
          inspectorOpen && activeTool
            ? 'bg-indigo-600/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
            : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10'
        }`}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
        <span>Style</span>
      </button>
    </div>
  );
};
