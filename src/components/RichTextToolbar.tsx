import React, { useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowUpDown,
  Bold,
  Check,
  Italic,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Minus,
  MoveHorizontal,
  Pencil,
  Plus,
  RemoveFormatting,
  SlidersHorizontal,
  Strikethrough,
  Trash2,
  Underline,
  Unlink,
} from 'lucide-react';
import type {
  FontFamilyOption,
  FontWeightOption,
  TextAlignment,
  TextResizeMode,
} from '../types/margin';
import { sanitizeLinkUrl, type SelectionFormatState } from '../utils/richText';

const QUICK_TEXT_COLORS = [
  { hex: '#111827', name: 'Black' },
  { hex: '#ec4558', name: 'Red' },
  { hex: '#276aee', name: 'Blue' },
  { hex: '#29bf85', name: 'Green' },
  { hex: '#ff903b', name: 'Orange' },
  { hex: '#9855df', name: 'Purple' },
] as const;

const FONT_FAMILIES: FontFamilyOption[] = [
  'Helvetica',
  'Plus Jakarta Sans',
  'Georgia',
  'Times',
  'Courier',
];

const FONT_WEIGHTS: { value: FontWeightOption; label: string }[] = [
  { value: 300, label: 'Light' },
  { value: 400, label: 'Regular' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'Semibold' },
  { value: 700, label: 'Bold' },
];

export interface RichTextToolbarProps {
  format: SelectionFormatState;
  resizeMode: TextResizeMode;
  isEditing: boolean;
  style?: React.CSSProperties;
  onChangeFontFamily: (family: FontFamilyOption) => void;
  onChangeFontWeight: (weight: FontWeightOption) => void;
  onChangeFontSize: (size: number) => void;
  onToggleBold: () => void;
  onToggleItalic: () => void;
  onToggleUnderline: () => void;
  onToggleStrikethrough: () => void;
  onChangeColor: (hex: string) => void;
  onChangeOpacity: (opacity: number) => void;
  onChangeAlignment: (align: TextAlignment) => void;
  onChangeLineHeight: (lineHeight: number) => void;
  onChangeLetterSpacing: (letterSpacing: number) => void;
  onToggleList: (listType: 'bullet' | 'number') => void;
  onApplyLink: (url: string | null) => void;
  onClearFormatting: () => void;
  onChangeResizeMode: (mode: TextResizeMode) => void;
  onStartEdit: () => void;
  onDoneEdit: () => void;
  onDelete: () => void;
}

type OpenPopover = 'color' | 'spacing' | 'link' | null;

export const RichTextToolbar: React.FC<RichTextToolbarProps> = ({
  format,
  resizeMode,
  isEditing,
  style,
  onChangeFontFamily,
  onChangeFontWeight,
  onChangeFontSize,
  onToggleBold,
  onToggleItalic,
  onToggleUnderline,
  onToggleStrikethrough,
  onChangeColor,
  onChangeOpacity,
  onChangeAlignment,
  onChangeLineHeight,
  onChangeLetterSpacing,
  onToggleList,
  onApplyLink,
  onClearFormatting,
  onChangeResizeMode,
  onStartEdit,
  onDoneEdit,
  onDelete,
}) => {
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [linkDraft, setLinkDraft] = useState(format.link || '');
  const [linkError, setLinkError] = useState('');

  const keepSelection = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const btnBase =
    'flex h-6 w-6 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white';
  const btnActive =
    'bg-indigo-600 text-white hover:bg-indigo-700 hover:text-white dark:bg-indigo-500 dark:text-white dark:hover:bg-indigo-400';

  const handleOpenLinkPopover = () => {
    if (openPopover === 'link') {
      setOpenPopover(null);
      return;
    }
    setLinkDraft(format.link || '');
    setLinkError('');
    setOpenPopover('link');
  };

  const handleSubmitLink = () => {
    const trimmed = linkDraft.trim();
    if (!trimmed) {
      onApplyLink(null);
      setOpenPopover(null);
      return;
    }
    const safe = sanitizeLinkUrl(trimmed);
    if (!safe) {
      setLinkError('Enter a valid http(s):// or mailto: URL');
      return;
    }
    onApplyLink(safe);
    setLinkError('');
    setOpenPopover(null);
  };

  return (
    <div
      role="toolbar"
      aria-label="Text formatting toolbar"
      style={style}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute z-50 w-[444px] max-w-[calc(100vw-24px)] select-none rounded-xl border border-slate-200/90 bg-white/95 p-1.5 shadow-[0_8px_30px_rgba(15,23,42,0.14)] backdrop-blur-md dark:border-white/15 dark:bg-[#1E222B]/95 dark:shadow-[0_10px_32px_rgba(0,0,0,0.5)]"
    >
      {/* Row 1: Font family, Font weight, Font size, B / I / U / S, Color & Opacity */}
      <div className="flex items-center gap-1">
        <select
          aria-label="Font family"
          title="Font family"
          value={format.family}
          onChange={(e) => onChangeFontFamily(e.target.value as FontFamilyOption)}
          className="h-6 max-w-[106px] rounded-md border border-slate-200/80 bg-slate-50 px-1.5 text-[11px] font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-100"
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f} value={f} className="bg-white text-slate-900 dark:bg-[#1E222B] dark:text-slate-100">
              {f}
            </option>
          ))}
        </select>

        <select
          aria-label="Font weight"
          title="Font weight"
          value={format.weight}
          onChange={(e) => onChangeFontWeight(Number(e.target.value) as FontWeightOption)}
          className="h-6 w-[74px] rounded-md border border-slate-200/80 bg-slate-50 px-1 text-[11px] font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-100"
        >
          {FONT_WEIGHTS.map((w) => (
            <option
              key={w.value}
              value={w.value}
              className="bg-white text-slate-900 dark:bg-[#1E222B] dark:text-slate-100"
            >
              {w.label}
            </option>
          ))}
        </select>

        {/* Font size stepper */}
        <div className="flex items-center rounded-md border border-slate-200/80 bg-slate-50 px-0.5 dark:border-white/10 dark:bg-white/[0.06]">
          <button
            type="button"
            title="Decrease font size"
            aria-label="Decrease text size"
            onMouseDown={keepSelection}
            onClick={() => onChangeFontSize(Math.max(8, format.size - 1))}
            className="flex h-5 w-5 items-center justify-center rounded text-slate-600 hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span
            data-testid="selected-text-size"
            className="min-w-[30px] text-center font-mono text-[11px] font-medium tabular-nums text-slate-800 dark:text-slate-100"
          >
            {format.size}pt
          </span>
          <button
            type="button"
            title="Increase font size"
            aria-label="Increase text size"
            onMouseDown={keepSelection}
            onClick={() => onChangeFontSize(Math.min(96, format.size + 1))}
            className="flex h-5 w-5 items-center justify-center rounded text-slate-600 hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>

        <span className="h-4 w-px bg-slate-200 dark:bg-white/10" />

        {/* Bold / Italic / Underline / Strikethrough */}
        <button
          type="button"
          title="Bold (Cmd+B)"
          aria-label="Bold"
          aria-pressed={format.bold}
          onMouseDown={keepSelection}
          onClick={onToggleBold}
          className={`${btnBase} ${format.bold ? btnActive : ''}`}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Italic (Cmd+I)"
          aria-label="Italic"
          aria-pressed={format.italic}
          onMouseDown={keepSelection}
          onClick={onToggleItalic}
          className={`${btnBase} ${format.italic ? btnActive : ''}`}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Underline (Cmd+U)"
          aria-label="Underline"
          aria-pressed={format.underline}
          onMouseDown={keepSelection}
          onClick={onToggleUnderline}
          className={`${btnBase} ${format.underline ? btnActive : ''}`}
        >
          <Underline className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Strikethrough"
          aria-label="Strikethrough"
          aria-pressed={format.strikethrough}
          onMouseDown={keepSelection}
          onClick={onToggleStrikethrough}
          className={`${btnBase} ${format.strikethrough ? btnActive : ''}`}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </button>

        <span className="h-4 w-px bg-slate-200 dark:bg-white/10" />

        {/* Color & Opacity popover trigger */}
        <button
          type="button"
          title="Text color & opacity"
          aria-label="Text color and opacity"
          aria-expanded={openPopover === 'color'}
          onMouseDown={keepSelection}
          onClick={() => setOpenPopover((v) => (v === 'color' ? null : 'color'))}
          className={`flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10 ${
            openPopover === 'color' ? 'bg-slate-100 dark:bg-white/10' : ''
          }`}
        >
          <span
            className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20 dark:ring-white/25"
            style={{ backgroundColor: format.color, opacity: format.opacity / 100 }}
          />
          <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
            {Math.round(format.opacity)}%
          </span>
        </button>
      </div>

      {/* Row 2: Alignment, Lists, Spacing, Sizing Modes, Hyperlink, Clear, Edit/Done, Delete */}
      <div className="mt-1 flex items-center justify-between gap-1 border-t border-slate-200/70 pt-1 dark:border-white/[0.08]">
        <div className="flex items-center gap-0.5">
          {/* Alignment (Left, Center, Right, Justify) */}
          {(
            [
              { id: 'left', icon: AlignLeft, label: 'Align left' },
              { id: 'center', icon: AlignCenter, label: 'Align center' },
              { id: 'right', icon: AlignRight, label: 'Align right' },
              { id: 'justify', icon: AlignJustify, label: 'Justify text' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = format.alignment === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                aria-pressed={active}
                onMouseDown={keepSelection}
                onClick={() => onChangeAlignment(item.id)}
                className={`${btnBase} ${active ? btnActive : ''}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}

          <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-white/10" />

          {/* Lists */}
          <button
            type="button"
            title="Bulleted list"
            aria-label="Bulleted list"
            aria-pressed={format.listType === 'bullet'}
            onMouseDown={keepSelection}
            onClick={() => onToggleList('bullet')}
            className={`${btnBase} ${format.listType === 'bullet' ? btnActive : ''}`}
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Numbered list"
            aria-label="Numbered list"
            aria-pressed={format.listType === 'number'}
            onMouseDown={keepSelection}
            onClick={() => onToggleList('number')}
            className={`${btnBase} ${format.listType === 'number' ? btnActive : ''}`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>

          <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-white/10" />

          {/* Line spacing & Letter spacing */}
          <button
            type="button"
            title="Line & letter spacing"
            aria-label="Line and letter spacing"
            aria-expanded={openPopover === 'spacing'}
            onMouseDown={keepSelection}
            onClick={() => setOpenPopover((v) => (v === 'spacing' ? null : 'spacing'))}
            className={`${btnBase} ${
              openPopover === 'spacing' ? 'bg-slate-200/80 text-slate-900 dark:bg-white/15 dark:text-white' : ''
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          {/* Hyperlink */}
          <button
            type="button"
            title={format.link ? `Edit link (${format.link})` : 'Add hyperlink'}
            aria-label="Hyperlink"
            aria-pressed={Boolean(format.link)}
            onMouseDown={keepSelection}
            onClick={handleOpenLinkPopover}
            className={`${btnBase} ${format.link ? btnActive : ''}`}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>

          {/* Clear Formatting */}
          <button
            type="button"
            title="Clear formatting"
            aria-label="Clear formatting"
            onMouseDown={keepSelection}
            onClick={onClearFormatting}
            className={btnBase}
          >
            <RemoveFormatting className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right group: Figma 3 Resize Modes + Edit/Done + Delete */}
        <div className="flex items-center gap-1">
          <div
            role="group"
            aria-label="Text resizing mode"
            className="flex items-center rounded-md bg-slate-100 p-0.5 dark:bg-white/[0.08]"
          >
            {(
              [
                {
                  id: 'autoWidth',
                  icon: MoveHorizontal,
                  label: 'Auto Width',
                  tip: 'Auto Width — expands horizontally as you type',
                },
                {
                  id: 'autoHeight',
                  icon: ArrowUpDown,
                  label: 'Auto Height',
                  tip: 'Auto Height — adjusts height automatically as text wraps',
                },
                {
                  id: 'fixed',
                  icon: Maximize2,
                  label: 'Fixed Size',
                  tip: 'Fixed Size — manual width and height',
                },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = resizeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.tip}
                  aria-label={m.label}
                  aria-pressed={active}
                  onMouseDown={keepSelection}
                  onClick={() => onChangeResizeMode(m.id)}
                  className={`flex h-5 w-6 items-center justify-center rounded transition-colors ${
                    active
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                </button>
              );
            })}
          </div>

          <span className="h-4 w-px bg-slate-200 dark:bg-white/10" />

          {isEditing ? (
            <button
              type="button"
              title="Finish editing (Esc)"
              aria-label="Done editing text"
              onMouseDown={keepSelection}
              onClick={onDoneEdit}
              className="inline-flex h-6 items-center gap-1 rounded-md bg-indigo-600 px-2 text-[11px] font-medium text-white shadow-xs hover:bg-indigo-700"
            >
              <Check className="h-3 w-3" />
              Done
            </button>
          ) : (
            <button
              type="button"
              title="Edit text (double-click)"
              aria-label="Edit text"
              onClick={onStartEdit}
              className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
          )}

          <button
            type="button"
            title="Delete text box"
            aria-label="Delete text"
            onClick={onDelete}
            className="flex h-6 w-6 items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Popover: Color & Opacity */}
      {openPopover === 'color' && (
        <div className="mt-1.5 rounded-lg border border-slate-200/80 bg-slate-50/95 p-2 dark:border-white/10 dark:bg-[#151820]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {QUICK_TEXT_COLORS.map((c) => {
                const active = format.color.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    title={`Text color ${c.name}`}
                    aria-label={`Text color ${c.name}`}
                    onMouseDown={keepSelection}
                    onClick={() => onChangeColor(c.hex)}
                    style={{ backgroundColor: c.hex }}
                    className={`h-5 w-5 rounded-full transition-transform hover:scale-110 ${
                      active
                        ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-[#151820]'
                        : 'ring-1 ring-black/15 dark:ring-white/20'
                    }`}
                  />
                );
              })}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <span>Custom</span>
              <input
                type="color"
                aria-label="Custom text color"
                value={format.color}
                onChange={(e) => onChangeColor(e.target.value)}
                className="h-5 w-7 cursor-pointer rounded border border-slate-300 bg-transparent dark:border-white/20"
              />
            </label>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <label
              htmlFor="rt-opacity-range"
              className="w-14 text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Opacity
            </label>
            <input
              id="rt-opacity-range"
              type="range"
              aria-label="Text opacity"
              min={10}
              max={100}
              step={1}
              value={format.opacity}
              onChange={(e) => onChangeOpacity(Number(e.target.value))}
              className="flex-1 accent-indigo-600"
            />
            <span className="w-9 text-right font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
              {Math.round(format.opacity)}%
            </span>
          </div>
        </div>
      )}

      {/* Popover: Line Spacing & Letter Spacing */}
      {openPopover === 'spacing' && (
        <div className="mt-1.5 space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/95 p-2 dark:border-white/10 dark:bg-[#151820]">
          <div className="flex items-center gap-2">
            <label
              htmlFor="rt-line-height"
              className="w-24 text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Line spacing
            </label>
            <input
              id="rt-line-height"
              type="range"
              aria-label="Line spacing"
              min={1.0}
              max={2.4}
              step={0.05}
              value={format.lineHeight}
              onChange={(e) => onChangeLineHeight(Number(e.target.value))}
              className="flex-1 accent-indigo-600"
            />
            <span className="w-10 text-right font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-200">
              {format.lineHeight.toFixed(2)}x
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label
              htmlFor="rt-letter-spacing"
              className="w-24 text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Letter spacing
            </label>
            <input
              id="rt-letter-spacing"
              type="range"
              aria-label="Letter spacing"
              min={-1}
              max={8}
              step={0.25}
              value={format.letterSpacing}
              onChange={(e) => onChangeLetterSpacing(Number(e.target.value))}
              className="flex-1 accent-indigo-600"
            />
            <span className="w-10 text-right font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-200">
              {format.letterSpacing.toFixed(1)}pt
            </span>
          </div>
        </div>
      )}

      {/* Popover: Hyperlink */}
      {openPopover === 'link' && (
        <div className="mt-1.5 rounded-lg border border-slate-200/80 bg-slate-50/95 p-2 dark:border-white/10 dark:bg-[#151820]">
          <div className="flex items-center gap-1.5">
            <input
              type="url"
              aria-label="Hyperlink URL"
              value={linkDraft}
              onChange={(e) => {
                setLinkDraft(e.target.value);
                setLinkError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmitLink();
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setOpenPopover(null);
                }
              }}
              placeholder="https://example.com"
              className="h-7 flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/15 dark:bg-[#1E222B] dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleSubmitLink}
              className="h-7 rounded-md bg-indigo-600 px-2.5 text-[11px] font-medium text-white hover:bg-indigo-700"
            >
              Apply
            </button>
            {format.link && (
              <button
                type="button"
                title="Remove link"
                aria-label="Remove link"
                onClick={() => {
                  onApplyLink(null);
                  setOpenPopover(null);
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-rose-600 hover:bg-rose-50 dark:border-white/15 dark:text-rose-400 dark:hover:bg-rose-500/15"
              >
                <Unlink className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {linkError && (
            <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{linkError}</p>
          )}
        </div>
      )}
    </div>
  );
};
