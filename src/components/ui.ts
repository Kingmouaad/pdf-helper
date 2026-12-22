// Tailwind class strings used by more than one component. Two utilities that set the same
// property don't override each other by order, so each string sets a property only once.

const FADE =
  "[transition:background-color_0.12s_ease,border-color_0.12s_ease,translate_0.08s_ease]";
// These change colour at once, without a fade.
const SNAP = "[transition:translate_0.08s_ease]";

const TONES = {
  dock: `${FADE} border-transparent text-ink hover:enabled:bg-surface-hover aria-pressed:border-accent aria-pressed:bg-accent-soft`,
  ghost: `${FADE} border-line bg-white/3 text-ink hover:enabled:bg-surface-hover aria-pressed:border-accent aria-pressed:bg-accent/18`,
  danger: `${FADE} border-line bg-white/3 text-[#f87171] hover:enabled:bg-surface-hover`,
  primary: `${SNAP} border-transparent bg-accent text-on-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_4px_14px_rgba(232,162,122,0.28)] hover:enabled:bg-accent-hover`,
  success: `${SNAP} border-transparent bg-[#16a34a] text-white`,
};

const SIZES = {
  xs: "rounded-lg px-2 py-1 text-xs",
  md: "rounded-lg px-[11px] py-1.5 text-sm",
  lg: "rounded-lg px-5 py-2.5 text-base",
  icon: "size-7 rounded-lg text-lg",
  /** Toolbar and dock: a 44px target. */
  bar: "min-h-11 min-w-11 rounded-lg px-[11px] py-1.5 text-sm",
  popup: "min-h-10 rounded-xl px-[11px] py-1.5 text-sm",
};

export const btn = (tone: keyof typeof TONES, size: keyof typeof SIZES = "md") =>
  `inline-flex cursor-pointer items-center justify-center gap-[7px] border leading-[normal] font-medium active:enabled:translate-y-px disabled:cursor-default disabled:opacity-40 [&_svg]:shrink-0 ${TONES[tone]} ${SIZES[size]}`;

// Ask AI panel and its cards.
const AI_BASE =
  "inline-flex cursor-pointer items-center gap-2 rounded-xl text-sm disabled:cursor-default disabled:opacity-50";
const AI_OUTLINE = `${AI_BASE} border hover:enabled:bg-surface-hover`;

export const aiBtn = {
  plain: `${AI_OUTLINE} min-h-11 min-w-11 justify-center border-line-strong px-3.5 text-ink`,
  accent: `${AI_OUTLINE} min-h-11 min-w-11 justify-center border-line-strong px-3.5 text-accent`,
  term: `${AI_OUTLINE} min-h-11 min-w-[72px] justify-center border-line-strong px-3.5 text-accent`,
  primary: `${AI_BASE} min-h-11 min-w-11 justify-center border border-accent bg-accent px-3.5 font-semibold text-on-accent`,
  tool: `${AI_OUTLINE} min-h-14 min-w-11 justify-center px-1 text-ink`,
  option: `${AI_OUTLINE} min-h-11 min-w-11 justify-start px-3.5 py-2 text-start text-ink`,
  switch: `${AI_BASE} group/switch min-h-11 min-w-11 justify-center text-ink hover:enabled:bg-surface-hover`,
};

/** Border and fill of a quiz option or a box in a diagram. */
export const answerTone = (ok: boolean | undefined) =>
  ok === undefined
    ? "border-line-strong"
    : ok
      ? "border-[#3e8563] bg-[#14241c]"
      : "border-[#b4472e] bg-[#2a1a16]";

export const AI_NOTE = "text-xs text-muted";

export const KBD =
  "rounded-[5px] border border-b-2 border-line-strong bg-app px-1.5 py-px font-sans text-2xs";

export const MUTED = "text-[12.5px] leading-[1.45] text-muted";
export const MUTED_TINY = "text-[11.5px] text-muted";
export const LINK_BTN =
  "cursor-pointer [font-family:revert] text-xs leading-[normal] text-accent-hover underline";

export const INPUT =
  "h-[34px] w-full rounded-md border border-line bg-app px-2.5 text-sm leading-[normal] text-ink focus:border-accent focus:outline-none";
export const FIELD_LABEL = "mb-1 block text-xs font-medium text-muted";
export const FORM_GRID = "grid grid-cols-[1fr_1fr] gap-2.5";
export const CHECKBOX = "inline-flex cursor-pointer items-center gap-[7px] text-sm";

const PILL_BASE = "inline-flex items-center rounded-full py-0.5 text-2xs";
export const PILL = `${PILL_BASE} px-[7px] font-medium`;
export const PILL_MUTED = `${PILL} bg-white/8 text-muted`;
export const providerBadge = (kind: "local" | "cloud") =>
  `${PILL_BASE} border px-2 font-semibold ${
    kind === "local"
      ? "border-[#10b981]/35 bg-[#10b981]/16 text-[#6ee7b7]"
      : "border-[#3b82f6]/35 bg-[#3b82f6]/16 text-info"
  }`;
export const POS_BADGE =
  "mr-1.5 inline-block rounded-sm bg-white/8 px-1.5 py-px text-2xs font-semibold text-[#cbd5e1]";

export const ERROR_BANNER =
  "rounded-lg border border-danger/40 bg-danger/14 px-3 py-2.5 text-sm text-[#ffb8bd]";

// Right side panels
export const PANEL =
  "flex min-h-0 shrink-0 animate-slide-in flex-col border-l border-line bg-surface";
export const PANEL_HEADER =
  "flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5";
export const PANEL_TITLE = "text-base font-semibold";
export const PANEL_ACTIONS = "flex items-center gap-1.5";

// Modals
export const MODAL_BACKDROP =
  "fixed inset-0 z-120 flex animate-fade-in items-center justify-center bg-[rgba(8,10,14,0.7)] p-5 backdrop-blur-[3px]";
export const MODAL_CARD =
  "flex max-h-[88vh] w-full animate-pop-in flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-pop";
export const MODAL_HEADER =
  "flex items-center justify-between border-b border-line px-[18px] py-3.5";
export const MODAL_TITLE = "text-[17px] font-bold";
export const MODAL_BODY = "flex flex-col gap-3.5 overflow-y-auto px-[18px] py-4";
