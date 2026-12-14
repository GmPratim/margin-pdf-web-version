import React, { useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ChevronDown,
  ChevronUp,
  Copy,
  MinusCircle,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_TYPOGRAPHY,
  MARGIN_PALETTE,
  TOOL_META,
  type Annotation,
  type FontFamilyOption,
  type FontWeightOption,
  type MarkStyle,
  type MarkTool,
  type TextResizeMode,
  type Typography,
} from '../types/margin';

interface StyleInspectorProps {
  tool: MarkTool;
  style: MarkStyle;
  selectedAnnotation: Annotation | null;
  strokeAssist: boolean;
  customColors: string[];
  savedStyles: MarkStyle[];
  onChangeStyle: (next: MarkStyle) => void;
  onToggleStrokeAssist: (enabled: boolean) => void;
  onAddCustomColor: (hex: string) => void;
  onSaveStylePreset: (style: MarkStyle) => void;
  onRemoveStylePreset: (index: number) => void;
  onResetStyle: () => void;
  onEditSelectedText: () => void;
  onDeleteSelected: () => void;
  onClose: () => void;
}

const FONT_OPTIONS: FontFamilyOption[] = [
  'Helvetica',
  'Georgia',
  'Times',
  'Courier',
  'Plus Jakarta Sans',
];

export const StyleInspector: React.FC<StyleInspectorProps> = ({
  tool,
  style,
  selectedAnnotation,
  strokeAssist,
  customColors,
  savedStyles,
  onChangeStyle,
  onToggleStrokeAssist,
  onAddCustomColor,
  onSaveStylePreset,
  onRemoveStylePreset,
  onResetStyle,
  onEditSelectedText,
  onDeleteSelected,
  onClose,
}) => {
  const [showMore, setShowMore] = useState(false);
  const [addingColor, setAddingColor] = useState(false);
  const [draftColor, setDraftColor] = useState(style.color);

  const meta = TOOL_META[tool];
  const typography: Typography = style.typography ?? meta.initialStyle.typography ?? DEFAULT_TYPOGRAPHY;

  const updateTypography = (patch: Partial<Typography>) => {
    onChangeStyle({
      ...style,
      typography: { ...typography, ...patch },
    });
  };

  const palette = [...MARGIN_PALETTE, ...customColors.filter((c) => !MARGIN_PALETTE.includes(c))];

  return (
    <aside
      aria-label="Style inspector"
      className="flex h-full w-[244px] shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-[#FAFAFB] dark:border-white/[0.08] dark:bg-[#1A1D24]"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-white/[0.07]">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {meta.label}
          </h2>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Shortcut {meta.shortcut}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close style inspector"
          className="rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-4 p-4 text-xs">
        {/* Selected Annotation Quick Actions OR Contextual Tool Hint */}
        {selectedAnnotation ? (
          <div className="space-y-2">
            {(selectedAnnotation.tool === 'note' ||
              selectedAnnotation.tool === 'textBox' ||
              selectedAnnotation.tool === 'callout' ||
              selectedAnnotation.tool === 'insert' ||
              selectedAnnotation.tool === 'replace') && (
              <button
                type="button"
                onClick={onEditSelectedText}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-left font-medium text-slate-800 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
              >
                {selectedAnnotation.tool === 'replace' || selectedAnnotation.tool === 'insert'
                  ? 'Edit Suggestion...'
                  : 'Edit Text...'}
              </button>
            )}
            <button
              type="button"
              onClick={onDeleteSelected}
              className="inline-flex w-full items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Markup
            </button>
          </div>
        ) : (
          <p className="leading-relaxed text-slate-600 dark:text-slate-400">{meta.hint}</p>
        )}

        {/* Stroke Assist Toggle for Pen & Marker */}
        {meta.isInk && (
          <label className="flex items-center justify-between gap-2 border-t border-slate-200/80 pt-3.5 dark:border-white/[0.07]">
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Stroke Assist
            </span>
            <input
              type="checkbox"
              checked={strokeAssist}
              onChange={(e) => onToggleStrokeAssist(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>
        )}

        {tool !== 'eraser' && (
          <>
            {/* Color Palette */}
            <div className="border-t border-slate-200/80 pt-3.5 dark:border-white/[0.07]">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {meta.isBox ? 'Text Color' : 'Color'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftColor(style.color);
                    setAddingColor((v) => !v);
                  }}
                  aria-label="Add custom color"
                  className="rounded p-0.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {addingColor && (
                <div className="mb-3 space-y-2 rounded-md border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-white/5">
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">Pick color</span>
                    <input
                      type="color"
                      value={draftColor}
                      onChange={(e) => setDraftColor(e.target.value)}
                      className="h-6 w-10 cursor-pointer rounded border-0 bg-transparent"
                    />
                  </label>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAddingColor(false)}
                      className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAddCustomColor(draftColor);
                        onChangeStyle({ ...style, color: draftColor });
                        setAddingColor(false);
                      }}
                      className="rounded bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-700"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-4 gap-2.5">
                {palette.map((hex) => {
                  const selected = style.color.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Color ${hex}`}
                      aria-pressed={selected}
                      onClick={() => onChangeStyle({ ...style, color: hex })}
                      className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-105 ${
                        selected
                          ? 'ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-[#1A1D24]'
                          : 'ring-1 ring-black/15 dark:ring-white/20'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>

              <label className="mt-3 flex items-center justify-between text-slate-600 dark:text-slate-300">
                <span>Custom color</span>
                <input
                  type="color"
                  aria-label="Custom color picker"
                  value={style.color}
                  onChange={(e) => onChangeStyle({ ...style, color: e.target.value })}
                  className="h-6 w-9 cursor-pointer rounded border border-slate-200 bg-transparent dark:border-white/15"
                />
              </label>
            </div>

            {/* Opacity Slider */}
            <div className="border-t border-slate-200/80 pt-3.5 dark:border-white/[0.07]">
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="margin-opacity-slider" className="font-medium text-slate-800 dark:text-slate-200">
                  Opacity
                </label>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {Math.round(style.opacity)}%
                </span>
              </div>
              <input
                id="margin-opacity-slider"
                type="range"
                min={5}
                max={100}
                step={1}
                value={style.opacity}
                onChange={(e) => onChangeStyle({ ...style, opacity: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>

            {/* Thickness Slider */}
            {meta.hasThickness && (
              <div className="border-t border-slate-200/80 pt-3.5 dark:border-white/[0.07]">
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="margin-thickness-slider" className="font-medium text-slate-800 dark:text-slate-200">
                    Thickness
                  </label>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {style.width.toFixed(1)} pt
                  </span>
                </div>
                <input
                  id="margin-thickness-slider"
                  type="range"
                  min={0.5}
                  max={meta.maxThickness}
                  step={0.5}
                  value={style.width}
                  onChange={(e) => onChangeStyle({ ...style, width: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
            )}

            {/* Typography Controls for Text Box & Callout */}
            {meta.isBox && (
              <div className="space-y-3 border-t border-slate-200/80 pt-3.5 dark:border-white/[0.07]">
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-800 dark:text-slate-200">
                    Font
                  </span>
                  <select
                    value={typography.family}
                    onChange={(e) => updateTypography({ family: e.target.value as FontFamilyOption })}
                    className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/15 dark:bg-[#232732] dark:text-slate-100"
                  >
                    {FONT_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-800 dark:text-slate-200">Size</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Decrease font size"
                      onClick={() => updateTypography({ size: Math.max(8, typography.size - 1) })}
                      className="flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                    >
                      -
                    </button>
                    <span className="w-11 text-center font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {typography.size} pt
                    </span>
                    <button
                      type="button"
                      aria-label="Increase font size"
                      onClick={() => updateTypography({ size: Math.min(96, typography.size + 1) })}
                      className="flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Alignment Segmented Control */}
                <div
                  className={`grid gap-1 rounded-md bg-slate-200/70 p-0.5 dark:bg-white/[0.08] ${
                    tool === 'textBox' ? 'grid-cols-4' : 'grid-cols-3'
                  }`}
                >
                  {(tool === 'textBox'
                    ? ([
                        { id: 'left', icon: AlignLeft, label: 'Align left' },
                        { id: 'center', icon: AlignCenter, label: 'Align center' },
                        { id: 'right', icon: AlignRight, label: 'Align right' },
                        { id: 'justify', icon: AlignJustify, label: 'Justify' },
                      ] as const)
                    : ([
                        { id: 'left', icon: AlignLeft, label: 'Align left' },
                        { id: 'center', icon: AlignCenter, label: 'Align center' },
                        { id: 'right', icon: AlignRight, label: 'Align right' },
                      ] as const)
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = typography.alignment === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-label={item.label}
                        aria-pressed={active}
                        onClick={() => updateTypography({ alignment: item.id })}
                        className={`flex h-7 items-center justify-center rounded transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </button>
                    );
                  })}
                </div>

                {tool === 'textBox' && (
                  <>
                    {/* Resize Mode */}
                    <div>
                      <span className="mb-1.5 block font-medium text-slate-800 dark:text-slate-200">
                        Resize Mode
                      </span>
                      <div className="grid grid-cols-3 gap-1 rounded-md bg-slate-200/70 p-0.5 dark:bg-white/[0.08]">
                        {(
                          [
                            { id: 'autoWidth', label: 'Auto W' },
                            { id: 'autoHeight', label: 'Auto H' },
                            { id: 'fixed', label: 'Fixed' },
                          ] as { id: TextResizeMode; label: string }[]
                        ).map((mode) => {
                          const active = (typography.resizeMode ?? 'autoHeight') === mode.id;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => updateTypography({ resizeMode: mode.id })}
                              className={`h-7 rounded text-[11px] font-medium transition-colors ${
                                active
                                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                              }`}
                            >
                              {mode.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Font Weight */}
                    <label className="block">
                      <span className="mb-1 block font-medium text-slate-800 dark:text-slate-200">
                        Weight
                      </span>
                      <select
                        value={typography.weight ?? 400}
                        onChange={(e) =>
                          updateTypography({ weight: Number(e.target.value) as FontWeightOption })
                        }
                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/15 dark:bg-[#232732] dark:text-slate-100"
                      >
                        <option value={300}>Light (300)</option>
                        <option value={400}>Regular (400)</option>
                        <option value={500}>Medium (500)</option>
                        <option value={600}>Semibold (600)</option>
                        <option value={700}>Bold (700)</option>
                      </select>
                    </label>

                    {/* Line Spacing */}
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label htmlFor="line-height-slider" className="text-slate-700 dark:text-slate-300">
                          Line spacing
                        </label>
                        <span className="font-mono tabular-nums text-slate-500">
                          {(typography.lineHeight ?? 1.35).toFixed(2)}×
                        </span>
                      </div>
                      <input
                        id="line-height-slider"
                        type="range"
                        min={1.0}
                        max={2.4}
                        step={0.05}
                        value={typography.lineHeight ?? 1.35}
                        onChange={(e) =>
                          updateTypography({ lineHeight: Number(e.target.value) })
                        }
                        className="w-full accent-indigo-600"
                      />
                    </div>

                    {/* Letter Spacing */}
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label htmlFor="letter-spacing-slider" className="text-slate-700 dark:text-slate-300">
                          Letter spacing
                        </label>
                        <span className="font-mono tabular-nums text-slate-500">
                          {(typography.letterSpacing ?? 0).toFixed(1)} px
                        </span>
                      </div>
                      <input
                        id="letter-spacing-slider"
                        type="range"
                        min={-1}
                        max={6}
                        step={0.25}
                        value={typography.letterSpacing ?? 0}
                        onChange={(e) =>
                          updateTypography({ letterSpacing: Number(e.target.value) })
                        }
                        className="w-full accent-indigo-600"
                      />
                    </div>
                  </>
                )}

                {tool === 'callout' && (
                  <>
                    <label className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                      <span>Background</span>
                      <input
                        type="color"
                        aria-label="Box background color"
                        value={typography.fill}
                        onChange={(e) =>
                          updateTypography({
                            fill: e.target.value,
                            backgroundOpacity:
                              typography.backgroundOpacity === 0 ? 95 : typography.backgroundOpacity,
                          })
                        }
                        className="h-6 w-9 cursor-pointer rounded border border-slate-200 bg-transparent dark:border-white/15"
                      />
                    </label>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label htmlFor="fill-op-slider" className="text-slate-700 dark:text-slate-300">
                          Fill opacity
                        </label>
                        <span className="font-mono tabular-nums text-slate-500">
                          {Math.round(typography.backgroundOpacity)}%
                        </span>
                      </div>
                      <input
                        id="fill-op-slider"
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={typography.backgroundOpacity}
                        onChange={(e) =>
                          updateTypography({ backgroundOpacity: Number(e.target.value) })
                        }
                        className="w-full accent-indigo-600"
                      />
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label htmlFor="border-op-slider" className="text-slate-700 dark:text-slate-300">
                          Border opacity
                        </label>
                        <span className="font-mono tabular-nums text-slate-500">
                          {Math.round(typography.borderOpacity)}%
                        </span>
                      </div>
                      <input
                        id="border-op-slider"
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={typography.borderOpacity}
                        onChange={(e) => updateTypography({ borderOpacity: Number(e.target.value) })}
                        className="w-full accent-indigo-600"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Show More: Presets & Reset */}
            <div className="border-t border-slate-200/80 pt-3 dark:border-white/[0.07]">
              <button
                type="button"
                onClick={() => setShowMore((v) => !v)}
                className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                {showMore ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {showMore ? 'Show Less' : 'Show More'}
              </button>

              {showMore && (
                <div className="mt-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSaveStylePreset(style)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                    >
                      <Copy className="h-3 w-3" />
                      Save Preset
                    </button>
                    <button
                      type="button"
                      onClick={onResetStyle}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  </div>

                  {savedStyles.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {savedStyles.map((item, i) => (
                        <div key={i} className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onChangeStyle(item)}
                            className="flex items-center gap-2 rounded px-1.5 py-1 hover:bg-slate-200/60 dark:hover:bg-white/10"
                          >
                            <span
                              className="h-3.5 w-3.5 rounded-full ring-1 ring-black/15"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                              {Math.round(item.opacity)}% · {item.width.toFixed(1)} pt
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove saved style ${i + 1}`}
                            onClick={() => onRemoveStylePreset(i)}
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <MinusCircle className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
