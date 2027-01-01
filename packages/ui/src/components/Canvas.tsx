/*
 * OpenGeo — Open dynamic geometry application
 * Copyright (C) 2026 Jan Willemson
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  circumcircle,
  formatDisplay,
  hasLineStyle,
  intersectLines,
  lineThrough,
  type Circle2,
  type GeoObject,
  type Line2,
  type LineStyle,
  type ObjectKind,
  type Point2,
  type Segment2,
} from 'kernel';
import {
  buildGrid,
  clipLineToBounds,
  fitToObjects,
  gridSnapStep,
  panBy,
  renderObjects,
  screenToWorld,
  snapToStep,
  svgLineStyle,
  worldBounds,
  worldToScreen,
  zoomAt,
  type Primitive,
  type RenderedObject,
  type ScreenPoint,
  type Size,
  type Viewport,
} from 'renderer';
import { getKernelVersion, kernel, subscribeKernel } from '../kernelStore';
import { settingsStore } from '../settingsStore';
import { LabelMath } from './LabelMath';
import { LineStyleControls } from './LineStyleControls';
import { TransformDraft, type Transform } from './TransformDraft';
import { SliderDraft, SliderOverlay } from './SliderControls';
import { TextDraft, TextOverlay } from './TextControls';

export const DEFAULT_VIEWPORT: Viewport = { centerX: 0, centerY: 1, scale: 50 };
/** Movement (px) below which a press counts as a click, not a drag. */
const CLICK_THRESHOLD_PX = 3;
/**
 * Same, but for construction tools: more forgiving, because normal hand
 * jitter must not silently swallow clicks — and tools never pan, so a drag
 * can only ever cancel its own click (dropping a point at the release spot
 * is the only accident to prevent).
 */
const TOOL_CLICK_THRESHOLD_PX = 6;
/** Screen distance (px) within which a click snaps to an existing point. */
const SNAP_RADIUS_PX = 14;
/** Screen distance (px) within which a press grabs a point (the drag magnet). */
const POINT_GRAB_RADIUS_PX = 16;

/** Label text metrics (matches .object-label: 13px system-ui, semibold). */
const LABEL_FONT_PX = 13;
/** Average glyph width used to estimate a label's text width. */
const LABEL_CHAR_WIDTH_PX = 7;
/** Descent below the text baseline. */
const LABEL_FONT_DESCENT_PX = 3;
/** Hit slack (px) around the label text box, so labels are easy to grab. */
const LABEL_HIT_SLACK_LEFT = 2;
const LABEL_HIT_SLACK_RIGHT = 6;
const LABEL_HIT_SLACK_TOP = 4;
const LABEL_HIT_SLACK_BOTTOM = 2;

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

type ToolId =
  | 'select'
  | 'point'
  | 'line'
  | 'segment'
  | 'circle'
  | 'circle3'
  | 'intersection'
  | 'projection'
  | 'midpoint'
  | 'incenter'
  | 'circumcenter'
  | 'length'
  | 'angle'
  | 'area'
  | 'parallel'
  | 'perpendicular'
  | 'bisector'
  | 'rotate'
  | 'homothety'
  | 'slider'
  | 'text';

/** State of a partially completed construction. */
type Pending =
  | { kind: 'points'; refs: string[] }
  | { kind: 'object'; id: string }
  /**
   * One half of a parallel/perpendicular construction: the expression
   * reference (`ref`, e.g. `A` or `A[2]`), what it is (`role`), and the base
   * object id (`id`, for the highlight).
   */
  | { kind: 'pair'; id: string; ref: string; role: 'line' | 'point' };

interface ToolDef {
  id: ToolId;
  icon: ReactNode;
  title: string;
  hint: string;
}

/** Shared stroke styling for the toolbox icons. */
const ICON_STROKE = {
  stroke: 'currentColor',
  strokeWidth: 1.8,
  fill: 'none',
  strokeLinecap: 'round',
} as const;

/** A filled marker dot for the toolbox icons. */
function dot(cx: number, cy: number, r: number): ReactNode {
  return <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;
}

/**
 * Toolbox icons are small geometric drawings (24×24 viewBox) that depict
 * what the tool actually constructs: a segment is a line with two dot
 * endpoints, a line extends over its points, the three-point circle shows
 * its three points, etc.
 */
function ToolIcon({ children }: { children: ReactNode }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

const TOOLS: ToolDef[] = [
  {
    id: 'select',
    icon: (
      <ToolIcon>
        <path
          d="M6 3 L18.5 12 L12.6 13.1 L15.8 20.2 L13 21.4 L9.9 14.3 L6 17.6 Z"
          fill="currentColor"
          stroke="none"
        />
      </ToolIcon>
    ),
    title: 'Select / Move — drag points, drag empty space to pan',
    hint: '',
  },
  // Point group: point, midpoint, intersection, rotate, homothety
  {
    id: 'point',
    icon: (
      <ToolIcon>
        {dot(12, 12, 3.2)}
      </ToolIcon>
    ),
    title: 'Point — click to place a point; on a line, segment or circle it attaches to it (two crossing lines: their intersection)',
    hint: 'Point: click to place — on a line, segment or circle it attaches (two lines: intersection)',
  },
  {
    id: 'midpoint',
    icon: (
      <ToolIcon>
        <line x1="4" y1="16.5" x2="20" y2="7.5" {...ICON_STROKE} />
        {dot(4, 16.5, 1.7)}
        {dot(20, 7.5, 1.7)}
        {dot(12, 12, 2.4)}
      </ToolIcon>
    ),
    title: 'Midpoint — click two points, or click a segment',
    hint: 'Midpoint: click two points, or click a segment',
  },
  {
    id: 'incenter',
    icon: (
      <ToolIcon>
        <path d="M12 4.5 L4.5 18.5 L19.5 18.5 Z" {...ICON_STROKE} />
        <line x1="4.5" y1="18.5" x2="12" y2="13.6" {...ICON_STROKE} strokeWidth="1" strokeDasharray="2 1.8" />
        <line x1="19.5" y1="18.5" x2="12" y2="13.6" {...ICON_STROKE} strokeWidth="1" strokeDasharray="2 1.8" />
        <line x1="12" y1="4.5" x2="12" y2="13.6" {...ICON_STROKE} strokeWidth="1" strokeDasharray="2 1.8" />
        {dot(12, 13.6, 1.9)}
      </ToolIcon>
    ),
    title: 'Incenter — click three points A, B, C: the incenter of triangle ABC',
    hint: 'Incenter: click the three vertices of the triangle',
  },
  {
    id: 'circumcenter',
    icon: (
      <ToolIcon>
        <circle cx="12" cy="13.3" r="8.6" {...ICON_STROKE} strokeWidth="1" strokeDasharray="2.4 2" />
        <path d="M12 4.7 L4.6 17.6 L19.4 17.6 Z" {...ICON_STROKE} />
        {dot(12, 13.3, 1.9)}
      </ToolIcon>
    ),
    title: 'Circumcenter — click three points A, B, C: the circumcenter of triangle ABC',
    hint: 'Circumcenter: click the three vertices of the triangle',
  },
  {
    id: 'intersection',
    icon: (
      <ToolIcon>
        <line x1="3" y1="19.5" x2="21" y2="4.5" {...ICON_STROKE} />
        <line x1="3" y1="4.5" x2="21" y2="19.5" {...ICON_STROKE} />
        {dot(12, 12, 2.4)}
      </ToolIcon>
    ),
    title: 'Intersection — click two lines, segments or circles',
    hint: 'Intersection: click two lines, segments or circles',
  },
  {
    id: 'projection',
    icon: (
      <ToolIcon>
        <line x1="3" y1="17.5" x2="21" y2="17.5" {...ICON_STROKE} />
        <line
          x1="12"
          y1="17.5"
          x2="12"
          y2="6"
          {...ICON_STROKE}
          strokeWidth="1.4"
          strokeDasharray="2.4 2"
        />
        {dot(12, 6, 2.1)}
        {dot(12, 17.5, 1.8)}
      </ToolIcon>
    ),
    title: 'Perpendicular projection — click a line or segment, then a point',
    hint: 'Projection: click a line or segment, then a point — the foot of the perpendicular',
  },
  {
    id: 'rotate',
    icon: (
      <ToolIcon>
        {/* The point (bottom left) rotates around the center to the top
            right, along the dashed arc. */}
        <path
          d="M 6.7 17.3 A 7.5 7.5 0 0 1 17.3 6.7"
          {...ICON_STROKE}
          strokeWidth="1.4"
          strokeDasharray="2.5 2.5"
        />
        <circle cx="12" cy="12" r="1.7" {...ICON_STROKE} strokeWidth="1.4" />
        <circle cx="6.7" cy="17.3" r="1.9" fill="currentColor" stroke="none" />
        <circle cx="17.3" cy="6.7" r="1.9" fill="currentColor" stroke="none" />
      </ToolIcon>
    ),
    title: 'Rotate — click the point to rotate, then the center; enter the angle (degrees, a slider, or an expression)',
    hint: 'Rotate: click the point, then the center of rotation — then the angle',
  },
  {
    id: 'homothety',
    icon: (
      <ToolIcon>
        {/* From the center (bottom left) through the point to its image. */}
        <line x1="5" y1="19" x2="19" y2="5" {...ICON_STROKE} strokeWidth="1.4" strokeDasharray="2.5 2.5" />
        <circle cx="5" cy="19" r="1.9" {...ICON_STROKE} fill="var(--surface)" strokeWidth="1.4" />
        {dot(10.5, 13.5, 1.9)}
        {dot(19, 5, 2.6)}
      </ToolIcon>
    ),
    title: 'Homothety — click the point to copy, then the center; enter the ratio (a number, a slider, or an expression)',
    hint: 'Homothety: click the point, then the center — then the ratio',
  },
  // Line group: segment, line, parallel, perpendicular
  {
    id: 'segment',
    icon: (
      <ToolIcon>
        <line x1="5" y1="17" x2="19" y2="7" {...ICON_STROKE} />
        {dot(5, 17, 2.3)}
        {dot(19, 7, 2.3)}
      </ToolIcon>
    ),
    title: 'Segment — click two endpoints',
    hint: 'Segment: click two endpoints',
  },
  {
    id: 'line',
    icon: (
      <ToolIcon>
        <line x1="2.5" y1="21" x2="21.5" y2="3.5" {...ICON_STROKE} />
        {dot(8.6, 15.4, 2.1)}
        {dot(15.4, 9.1, 2.1)}
      </ToolIcon>
    ),
    title: 'Line — click two points',
    hint: 'Line: click two points',
  },
  {
    id: 'parallel',
    icon: (
      <ToolIcon>
        <line x1="3" y1="9.5" x2="21" y2="3.5" {...ICON_STROKE} />
        <line x1="3" y1="16.5" x2="21" y2="10.5" {...ICON_STROKE} />
      </ToolIcon>
    ),
    title: 'Parallel — click a line or segment, then a point',
    hint: 'Parallel: click a line or segment, then a point',
  },
  {
    id: 'perpendicular',
    icon: (
      <ToolIcon>
        <line x1="3" y1="17" x2="21" y2="17" {...ICON_STROKE} />
        <line x1="12" y1="21" x2="12" y2="3" {...ICON_STROKE} />
        <path d="M12 14 L15 14 L15 17" {...ICON_STROKE} strokeWidth="1.4" />
      </ToolIcon>
    ),
    title: 'Perpendicular — click a line or segment, then a point',
    hint: 'Perpendicular: click a line or segment, then a point',
  },
  {
    id: 'bisector',
    icon: (
      <ToolIcon>
        <line x1="4.5" y1="19.5" x2="21" y2="19.5" {...ICON_STROKE} />
        <line x1="4.5" y1="19.5" x2="11.5" y2="3.5" {...ICON_STROKE} />
        <line
          x1="4.5"
          y1="19.5"
          x2="16.5"
          y2="11.5"
          {...ICON_STROKE}
          strokeWidth="1.4"
          strokeDasharray="2.4 2"
        />
      </ToolIcon>
    ),
    title: 'Angle bisector — click three points A, B, C in order: the bisector of ∠ABC (vertex B)',
    hint: 'Bisector: click A, then B (the vertex), then C — the bisector of ∠ABC',
  },
  // Circle group: circle, circle3
  {
    id: 'circle',
    icon: (
      <ToolIcon>
        <circle cx="12" cy="12" r="7.5" {...ICON_STROKE} />
        {dot(12, 12, 1.9)}
        {dot(17.3, 6.7, 2.1)}
      </ToolIcon>
    ),
    title: 'Circle — click the center, then a point on the circle',
    hint: 'Circle: click center, then a point on the circle',
  },
  {
    id: 'circle3',
    icon: (
      <ToolIcon>
        <circle cx="12" cy="12" r="7.5" {...ICON_STROKE} />
        {dot(12, 4.5, 2.1)}
        {dot(5.5, 15.8, 2.1)}
        {dot(18.5, 15.8, 2.1)}
      </ToolIcon>
    ),
    title: 'Circle through three points — click three points',
    hint: 'Circle through three points: click three points',
  },
  // Text and parametric group: text, slider
  {
    id: 'text',
    icon: (
      <ToolIcon>
        {/* A formula box: rounded rectangle with a fraction bar. */}
        <rect x="3.5" y="6.5" width="17" height="11" rx="2.5" {...ICON_STROKE} />
        <line x1="7.5" y1="12" x2="16.5" y2="12" {...ICON_STROKE} strokeWidth="1.4" />
        <circle cx="12" cy="9.4" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="12" cy="14.6" r="0.9" fill="currentColor" stroke="none" />
      </ToolIcon>
    ),
    title: 'Text — click the canvas to place a formula box (LaTeX-style: \\frac{|AB|}{|CD|}); shows the live value',
    hint: 'Text: click the canvas to place a formula box — LaTeX-style input, live value',
  },
  {
    id: 'slider',
    icon: (
      <ToolIcon>
        <line x1="4" y1="12" x2="20" y2="12" {...ICON_STROKE} />
        <circle cx="14.5" cy="12" r="3.4" fill="var(--surface)" stroke="currentColor" strokeWidth="1.8" />
      </ToolIcon>
    ),
    title: 'Slider — declare a number slider on the canvas (limits, step, start value)',
    hint: 'Slider: click the canvas to declare a slider — name, limits, step, start value',
  },
  // Measure group: length, angle
  {
    id: 'length',
    icon: (
      <ToolIcon>
        <line x1="5" y1="12" x2="19" y2="12" {...ICON_STROKE} />
        <line x1="5" y1="8" x2="5" y2="16" {...ICON_STROKE} strokeWidth="1.4" />
        <line x1="19" y1="8" x2="19" y2="16" {...ICON_STROKE} strokeWidth="1.4" />
        {dot(5, 12, 2.2)}
        {dot(19, 12, 2.2)}
      </ToolIcon>
    ),
    title: 'Length — click a segment to measure it',
    hint: 'Length: click a segment',
  },
  {
    id: 'angle',
    icon: (
      <ToolIcon>
        <line x1="5" y1="19" x2="20" y2="19" {...ICON_STROKE} />
        <line x1="5" y1="19" x2="16" y2="6" {...ICON_STROKE} />
        <path d="M 12 19 A 7 7 0 0 0 9.52 13.66" {...ICON_STROKE} strokeWidth="1.4" />
        {dot(5, 19, 2)}
      </ToolIcon>
    ),
    title: 'Angle — measure ∠ABC: click A, then the vertex B, then C',
    hint: 'Angle: click A, B, C in order — the vertex in the middle',
  },
  {
    id: 'area',
    icon: (
      <ToolIcon>
        {/* A filled triangle — the polygon area mode. */}
        <polygon
          points="12,4.5 4.5,18.5 19.5,18.5"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {dot(12, 4.5, 1.9)}
        {dot(4.5, 18.5, 1.9)}
        {dot(19.5, 18.5, 1.9)}
      </ToolIcon>
    ),
    title:
      'Area — click a circle to measure its area, or click points to measure a polygon (click the first point again to close it)',
    hint:
      'Area: click a circle, or click polygon points — click the first point again to close the polygon',
  },
];

function hintFor(tool: ToolId): string {
  return TOOLS.find((t) => t.id === tool)?.hint ?? '';
}

function defFor(id: ToolId): ToolDef {
  const def = TOOLS.find((t) => t.id === id);
  if (!def) throw new Error(`Unknown tool: ${id}`);
  return def;
}

/**
 * Tools that share one toolbar button: the main button shows the selected
 * tool, and hovering (or focusing) the group reveals the others in a
 * flyout extending to the right.
 */
const TOOL_GROUPS: { id: string; tools: ToolId[] }[] = [
  // Point creation tools (including rotate and homothety)
  { id: 'points', tools: ['point', 'midpoint', 'incenter', 'circumcenter', 'intersection', 'projection', 'rotate', 'homothety'] },
  // Line construction tools
  { id: 'lines', tools: ['segment', 'line', 'parallel', 'perpendicular', 'bisector'] },
  // Circle tools
  { id: 'circles', tools: ['circle', 'circle3'] },
  // Text and parametric tools
  { id: 'textparam', tools: ['text', 'slider'] },
  // Measurement tools
  { id: 'measure', tools: ['length', 'angle', 'area'] },
];

/**
 * Tools that place a new point where you click. Only these show the ghost
 * marker for the landing position — tools that click existing objects
 * (length, intersection, parallel, perpendicular) never place points, so
 * the marker would be misleading for them.
 */
const POINT_PLACING_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>([
  'point',
  'line',
  'segment',
  'midpoint',
  'incenter',
  'circumcenter',
  'circle',
  'circle3',
  'angle',
  'bisector',
  'area',
  'rotate',
  'homothety',
]);

/**
 * Tools whose construction uses points (the snap highlight applies): the
 * point-placing tools plus parallel/perpendicular, which reuse existing
 * points but never create them.
 */
const POINT_USING_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>([
  ...POINT_PLACING_TOOLS,
  'parallel',
  'perpendicular',
  'projection',
]);

const GROUP_OF_TOOL = new Map<ToolId, { id: string; tools: ToolId[] }>();
for (const group of TOOL_GROUPS) {
  for (const toolId of group.tools) {
    GROUP_OF_TOOL.set(toolId, group);
  }
}

type DragState = {
  mode: 'pan' | 'point' | 'label' | 'tool';
  objectId: string | null;
  startScreen: ScreenPoint;
  startViewport: Viewport;
  /** Label offset when a label drag started (mode 'label'). */
  startOffset?: { dx: number; dy: number };
  /** True when the dragged point is attached to an object and slides along it. */
  attached?: boolean;
  moved: boolean;
};

/** Open context menu: screen position (px, within the canvas panel) + target. */
type ContextMenu = {
  x: number;
  y: number;
  objectId: string;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function formatCoord(value: number): string {
  return formatDisplay(Math.round(value * 100) / 100);
}

function safeGetObject(idOrLabel: string): GeoObject | null {
  try {
    return kernel.getObject(idOrLabel);
  } catch {
    return null;
  }
}

function isIntersectable(kind: ObjectKind): boolean {
  return kind === 'line' || kind === 'segment' || kind === 'circle';
}

function isLineKind(kind: ObjectKind): boolean {
  return kind === 'line' || kind === 'segment';
}

/** A point pick from an expression reference (`A` or `A[2]`), with the base object id for the highlight. */
function pointPick(ref: string): { ref: string; role: 'point'; id: string } | null {
  const object = safeGetObject(ref.replace(/\[\d+\]$/, ''));
  return object ? { ref, role: 'point', id: object.id } : null;
}

/** Distance from point `p` to the segment `a`–`b` (world units). */
function pointSegmentDistance(p: Point2, a: Point2, b: Point2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * The circle through three points for the three-point-circle tool preview:
 * null when the points are collinear (or the circle would be absurdly large
 * near-collinear), so the dashed preview simply disappears there — the same
 * positions the kernel would reject on the third click.
 */
function circumcirclePreview(
  p1: Point2,
  p2: Point2,
  p3: Point2,
): { center: Point2; radius: number } | null {
  try {
    const circle = circumcircle(p1, p2, p3);
    if (!Number.isFinite(circle.radius) || circle.radius > 1e6) return null;
    return { center: circle.center, radius: circle.radius };
  } catch {
    return null; // collinear or degenerate
  }
}

export function Canvas({
  selectedId,
  onSelect,
  onViewportScaleChange,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /**
   * Reports the viewport scale (px per world unit) whenever it changes.
   * The tkz-euclide pane uses it to convert dragged-label offsets from
   * screen pixels into pt offsets that are world-faithful at the current
   * zoom (see the renderer's `tkz` exporter).
   */
  onViewportScaleChange?: (scale: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const fittedRef = useRef(false);

  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [snapTargetId, setSnapTargetId] = useState<string | null>(null);
  const [draggingPointId, setDraggingPointId] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const [tool, setTool] = useState<ToolId>('select');
  const [pending, setPending] = useState<Pending | null>(null);
  const [cursorScreen, setCursorScreen] = useState<ScreenPoint | null>(null);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [snapPreviewScreen, setSnapPreviewScreen] = useState<ScreenPoint | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenu | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  // The slider declaration popover (slider tool): click position, or null.
  const [sliderDraft, setSliderDraft] = useState<{ x: number; y: number } | null>(null);
  // The popover of the rotate and homothety tools: click position + picks.
  const [transformDraft, setTransformDraft] = useState<{
    x: number;
    y: number;
    transform: Transform;
  } | null>(null);
  // The formula-box popover (text tool): click position + world anchor.
  const [textDraft, setTextDraft] = useState<{
    x: number;
    y: number;
    anchor: { x: number; y: number };
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const version = useSyncExternalStore(subscribeKernel, getKernelVersion);

  // Track the container size.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setSize({ width: rect.width, height: rect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Fit the view to the existing objects once we know the size.
  useEffect(() => {
    if (fittedRef.current || size.width === 0 || size.height === 0) return;
    fittedRef.current = true;
    setViewport(fitToObjects(kernel.listObjects(), size) ?? DEFAULT_VIEWPORT);
  }, [size]);

  // Report the viewport scale upward (for the tkz-euclide pane's
  // world-faithful label offsets). Runs on mount and on every zoom.
  useEffect(() => {
    onViewportScaleChange?.(viewport.scale);
  }, [viewport.scale, onViewportScaleChange]);

  // Wheel zoom. React's onWheel is passive (cannot preventDefault), so we
  // attach a native non-passive listener instead.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      const factor = Math.exp(-event.deltaY * unit * 0.0015);
      const rect = svg.getBoundingClientRect();
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      setViewport((vp) => zoomAt(vp, factor, point, size));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [size]);

  /** Close the right-click menu (and any in-progress rename). */
  const closeContextMenu = () => {
    setContextMenu(null);
    setRenaming(false);
    setRenameError(null);
  };

  // Escape cancels the current construction and returns to the select tool.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPending(null);
        setCursorScreen(null);
        setHintError(null);
        setSliderDraft(null);
        setTransformDraft(null);
        setTextDraft(null);
        setTool('select');
        closeContextMenu();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close the context menu when clicking outside of it.
  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        closeContextMenu();
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [contextMenu]);

  // Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo (not while typing).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) kernel.redo();
        else kernel.undo();
      } else if (key === 'y') {
        event.preventDefault();
        kernel.redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Safety: close an open drag transaction if the canvas unmounts mid-drag.
  useEffect(() => () => kernel.endTransaction(), []);

  // Scene (re)rendering: the version counter is the kernel-change signal.
  const grid = useMemo(() => buildGrid(viewport, size), [viewport, size]);
  const settings = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSettings);
  const rendered = useMemo(
    () =>
      renderObjects(kernel.listObjects(), viewport, size, {
        evalFunction: (object, x) => kernel.evalFunction(object.id, x) as number,
        measurementPrecision: settings.displayPrecision,
        rightAngleStyle: settings.rightAngleStyle,
      }),
    [version, viewport, size, settings.displayPrecision, settings.rightAngleStyle],
  );

  // Points are drawn last, on top of the lines through them, as in the tkz
  // export.
  const drawOrder = useMemo(() => {
    const isPointKind = ({ kind }: RenderedObject) => kind === 'point' || kind === 'points';
    return [...rendered.filter((o) => !isPointKind(o)), ...rendered.filter(isPointKind)];
  }, [rendered]);

  // Ids of points the select tool can grab: free points, and points
  // attached to an object (slid along it with moveAttachedPoint). Other
  // dependent points are fixed by their definition and never grabbed.
  const movablePointIds = useMemo(() => {
    const ids = new Set<string>();
    for (const object of kernel.listObjects()) {
      if (object.kind !== 'point') continue;
      if (object.deps.length === 0 || kernel.canMoveAlong(object)) ids.add(object.id);
    }
    return ids;
  }, [version]);

  // --- tool helpers ---------------------------------------------------------

  /** The objects that are on the canvas: neither hidden nor nonexistent. */
  const objectsOnCanvas = (): GeoObject[] =>
    kernel.listObjects().filter((object) => !object.hidden && object.value !== null);

  /**
   * Nearest existing point within the snap radius. Returns an expression
   * reference: a plain label for points, or `Label[i]` (1-based, mathjs
   * style) for individual points of an intersection result.
   */
  const snapPoint = (screen: ScreenPoint): string | null => {
    let bestRef: string | null = null;
    let bestDist = SNAP_RADIUS_PX;
    for (const object of objectsOnCanvas()) {
      if (object.kind === 'point') {
        const s = worldToScreen(object.value as Point2, viewport, size);
        const d = Math.hypot(s.x - screen.x, s.y - screen.y);
        if (d <= bestDist) {
          bestDist = d;
          bestRef = object.label;
        }
      } else if (object.kind === 'points') {
        if (!Array.isArray(object.value)) continue;
        const points = object.value as Point2[];
        for (let i = 0; i < points.length; i++) {
          const s = worldToScreen(points[i], viewport, size);
          const d = Math.hypot(s.x - screen.x, s.y - screen.y);
          if (d <= bestDist) {
            bestDist = d;
            bestRef = `${object.label}[${i + 1}]`;
          }
        }
      }
    }
    return bestRef;
  };

  /**
   * Nearest line or segment of the given kinds within `radius` px of
   * `screen` — or null. Lines are infinite, so the distance to a line is
   * measured to the whole line; segments only count between their endpoints.
   * Used to recover an object that a point's hit area covers: a click on (or
   * near) a point that lies on a line means that line (or segment).
   */
  const nearestLineWithin = (
    screen: ScreenPoint,
    radius: number,
    kinds: readonly ('line' | 'segment')[] = ['line', 'segment'],
  ): GeoObject | null => {
    const world = screenToWorld(screen, viewport, size);
    const maxDist = radius / viewport.scale;
    let best: GeoObject | null = null;
    let bestDist = maxDist;
    for (const object of objectsOnCanvas()) {
      let distance = Infinity;
      if (object.kind === 'line') {
        if (!kinds.includes('line')) continue;
        const l = object.value as Line2;
        const norm = Math.hypot(l.a, l.b);
        if (norm > 0) {
          distance = Math.abs(l.a * world.x + l.b * world.y - l.c) / norm;
        }
      } else if (object.kind === 'segment') {
        if (!kinds.includes('segment')) continue;
        const s = object.value as Segment2;
        distance = pointSegmentDistance(world, s.p1, s.p2);
      } else {
        continue;
      }
      if (distance <= bestDist) {
        bestDist = distance;
        best = object;
      }
    }
    return best;
  };

  /** World point a new point would land at (grid-snapped when the mode is on). */
  const gridSnapWorld = (world: Point2): Point2 => {
    if (!snapToGrid) return world;
    // Snap to the minor grid lines (every visible intersection); integer
    // coordinates stay the target when the minor step is 1 or coarser.
    const step = gridSnapStep(viewport, size);
    return { kind: 'point', x: snapToStep(world.x, step), y: snapToStep(world.y, step) };
  };

  /** Expression reference for the point at `screen`: snap, else create one. */
  const ensurePoint = (screen: ScreenPoint): string => {
    const snapped = snapPoint(screen);
    if (snapped) return snapped;
    const world = gridSnapWorld(screenToWorld(screen, viewport, size));
    const x = snapToGrid ? world.x : Math.round(world.x * 100) / 100;
    const y = snapToGrid ? world.y : Math.round(world.y * 100) / 100;
    return kernel.define(`Point(${x}, ${y})`).label;
  };

  /** Screen position of a point reference (for previews); null if unresolvable. */
  const refScreen = (ref: string): ScreenPoint | null => {
    const indexed = /^([A-Za-z_\u0391-\u03A9\u03B1-\u03C9][A-Za-z0-9_\u0391-\u03A9\u03B1-\u03C9]*)\[(\d+)\]$/.exec(ref);
    try {
      if (indexed) {
        const object = kernel.getObject(indexed[1]);
        if (object.kind !== 'points') return null;
        const point = (object.value as Point2[])[Number(indexed[2]) - 1];
        if (!point) return null;
        return worldToScreen(point, viewport, size);
      }
      const object = kernel.getObject(ref);
      if (object.kind !== 'point') return null;
      return worldToScreen(object.value as Point2, viewport, size);
    } catch {
      return null;
    }
  };

  /** World position of a point reference (for previews); null if unresolvable. */
  const refWorld = (ref: string): Point2 | null => {
    const screen = refScreen(ref);
    return screen ? screenToWorld(screen, viewport, size) : null;
  };

  const switchTool = (next: ToolId) => {
    setTool(next);
    setPending(null);
    setCursorScreen(null);
    setSnapPreviewScreen(null);
    setHintError(null);
    setSliderDraft(null);
    setTransformDraft(null);
  };

  /** Execute the active tool's action for a clean click at `screen`. */
  const handleToolClick = (screen: ScreenPoint, objectId: string | null): void => {
    setHintError(null);
    try {
      switch (tool) {
        case 'point': {
          // Clicking an existing point does nothing (no duplicates).
          if (snapPoint(screen)) return;
          // Clicking on (or very close to) a line attaches the point to
          // it: where two lines cross, the point becomes their
          // intersection; on a single line it becomes the foot of the
          // perpendicular from the click position — a dependent point
          // that stays on the line when the line moves.
          const nearby = linesWithin(screen, SNAP_RADIUS_PX);
          if (nearby.length >= 2) {
            // Two *crossing* lines: the point becomes their intersection.
            // Parallel lines have no intersection — the kernel would record
            // a nonexistent point — so they fall through to the attachment
            // below, which uses the closest line.
            const [first, second] = nearby;
            const crossing =
              first.value !== null &&
              second.value !== null &&
              intersectLines(first.value as Line2, second.value as Line2) !== null;
            if (crossing) {
              kernel.define(`Intersection(${first.label}, ${second.label})`);
              return;
            }
          }
          if (nearby.length >= 1) {
            // A line under the click — or several parallel ones (no
            // intersection to attach to): the point becomes the foot of
            // the perpendicular from the click position, on the closest
            // line (nearby is sorted by distance).
            const world = gridSnapWorld(screenToWorld(screen, viewport, size));
            const x = snapToGrid ? world.x : Math.round(world.x * 100) / 100;
            const y = snapToGrid ? world.y : Math.round(world.y * 100) / 100;
            kernel.define(`Foot(${nearby[0].label}, ${x}, ${y})`);
            return;
          }
          // A segment attaches like a line, but the point stays on the
          // segment: Foot clamps the projection to the endpoints, and
          // dragging it slides it within the segment.
          const segment = nearestLineWithin(screen, SNAP_RADIUS_PX, ['segment']);
          if (segment) {
            const world = gridSnapWorld(screenToWorld(screen, viewport, size));
            const x = snapToGrid ? world.x : Math.round(world.x * 100) / 100;
            const y = snapToGrid ? world.y : Math.round(world.y * 100) / 100;
            kernel.define(`Foot(${segment.label}, ${x}, ${y})`);
            return;
          }
          // No line under the click: a circle gets an attached point too
          // (the point on the circle closest to the click).
          const circle = nearestCircleWithin(screen, SNAP_RADIUS_PX);
          if (circle) {
            const world = gridSnapWorld(screenToWorld(screen, viewport, size));
            const x = snapToGrid ? world.x : Math.round(world.x * 100) / 100;
            const y = snapToGrid ? world.y : Math.round(world.y * 100) / 100;
            kernel.define(`Foot(${circle.label}, ${x}, ${y})`);
            return;
          }
          ensurePoint(screen);
          return;
        }
        case 'line':
        case 'segment': {
          const command = tool === 'line' ? 'Line' : 'Segment';
          if (!pending || pending.kind !== 'points') {
            setPending({ kind: 'points', refs: [ensurePoint(screen)] });
          } else {
            const ref = ensurePoint(screen);
            if (ref === pending.refs[0]) {
              setHintError('Pick two different points');
              return;
            }
            kernel.define(`${command}(${pending.refs[0]}, ${ref})`);
            setPending(null);
            setCursorScreen(null);
          }
          return;
        }
        case 'midpoint': {
          // A single click on a segment marks that segment's midpoint.
          const object = objectId ? safeGetObject(objectId) : null;
          if (object?.kind === 'segment') {
            kernel.define(`Midpoint(${object.label})`);
            setPending(null);
            setCursorScreen(null);
            return;
          }
          if (!pending || pending.kind !== 'points') {
            setPending({ kind: 'points', refs: [ensurePoint(screen)] });
          } else {
            const ref = ensurePoint(screen);
            if (ref === pending.refs[0]) {
              setHintError('Pick two different points');
              return;
            }
            kernel.define(`Midpoint(${pending.refs[0]}, ${ref})`);
            setPending(null);
            setCursorScreen(null);
          }
          return;
        }
        case 'incenter':
        case 'circumcenter': {
          // Three clicks: the triangle's vertices — for the incenter /
          // circumcenter of triangle ABC click A, then B, then C; the
          // click order is exactly the Incenter(...)/Circumcenter(...)
          // argument order.
          const command = tool === 'incenter' ? 'Incenter' : 'Circumcenter';
          if (!pending || pending.kind !== 'points') {
            setPending({ kind: 'points', refs: [ensurePoint(screen)] });
            return;
          }
          const ref = ensurePoint(screen);
          if (pending.refs.includes(ref)) {
            setHintError('Pick three different points');
            return;
          }
          const refs = [...pending.refs, ref];
          if (refs.length < 3) {
            setPending({ kind: 'points', refs });
            return;
          }
          kernel.define(`${command}(${refs.join(', ')})`);
          setPending(null);
          setCursorScreen(null);
          return;
        }
        case 'circle': {
          if (!pending || pending.kind !== 'points') {
            setPending({ kind: 'points', refs: [ensurePoint(screen)] });
          } else {
            const ref = ensurePoint(screen);
            if (ref === pending.refs[0]) {
              setHintError('Pick a different point for the radius');
              return;
            }
            kernel.define(`Circle(${pending.refs[0]}, ${ref})`);
            setPending(null);
            setCursorScreen(null);
          }
          return;
        }
        case 'circle3': {
          if (!pending || pending.kind !== 'points') {
            setPending({ kind: 'points', refs: [ensurePoint(screen)] });
            return;
          }
          const ref = ensurePoint(screen);
          if (pending.refs.includes(ref)) {
            setHintError('Pick three different points');
            return;
          }
          const refs = [...pending.refs, ref];
          if (refs.length < 3) {
            setPending({ kind: 'points', refs });
            return;
          }
          kernel.define(`Circle(${refs[0]}, ${refs[1]}, ${refs[2]})`);
          setPending(null);
          setCursorScreen(null);
          return;
        }
        case 'length': {
          // The segment under the cursor wins; a point's hit area covering
          // the segment must not make it unmeasurable, so fall back to a
          // geometric search for the nearest segment.
          const object = objectId ? safeGetObject(objectId) : null;
          const segment =
            object?.kind === 'segment'
              ? object
              : nearestLineWithin(screen, SNAP_RADIUS_PX, ['segment']);
          if (!segment) {
            setHintError('Length: click a segment');
            return;
          }
          // The length mark lives on the segment's row, not as an object of
          // its own — clicking a segment that already carries one removes
          // it again (toggle).
          const existing = kernel.listObjects().find(
            (candidate) =>
              candidate.measurement === 'length' &&
              candidate.deps.length === 1 &&
              candidate.deps[0] === segment.label,
          );
          if (existing) {
            kernel.removeObject(existing.id);
          } else {
            kernel.define(`Distance(${segment.label})`);
          }
          return;
        }
        case 'angle': {
          // Three clicks in ∠-notation order: arm, vertex, arm — measuring
          // ∠ABC means clicking A, then B (the vertex), then C. The click
          // order is exactly the Angle(...) argument order.
          if (!pending || pending.kind !== 'points') {
            setPending({ kind: 'points', refs: [ensurePoint(screen)] });
            return;
          }
          const ref = ensurePoint(screen);
          if (pending.refs.includes(ref)) {
            setHintError('Pick three different points');
            return;
          }
          const refs = [...pending.refs, ref];
          if (refs.length < 3) {
            setPending({ kind: 'points', refs });
            return;
          }
          kernel.define(`Angle(${refs.join(', ')})`);
          setPending(null);
          setCursorScreen(null);
          return;
        }
        case 'area': {
          if (!pending || pending.kind !== 'points') {
            // First click: a point starts the polygon; a click on a
            // circle measures that circle's area in one step. A point
            // wins over a circle (a point on a circle starts the
            // polygon mode, per the tool's contract).
            const snapped = snapPoint(screen);
            if (snapped) {
              setPending({ kind: 'points', refs: [snapped] });
              return;
            }
            const circle = nearestCircleWithin(screen, SNAP_RADIUS_PX);
            if (circle) {
              kernel.define(`Area(${circle.label})`);
              return;
            }
            setHintError('Area: click a circle, or click points to build a polygon');
            return;
          }
          // Polygon mode: keep clicking the polygon's vertices; clicking
          // the first point again closes it (at least three vertices).
          const refs = pending.refs;
          const ref = ensurePoint(screen);
          if (ref === refs[0]) {
            if (refs.length < 3) {
              setHintError('A polygon needs at least three points');
              return;
            }
            kernel.define(`Area(${refs.join(', ')})`);
            setPending(null);
            setCursorScreen(null);
            return;
          }
          if (refs.includes(ref)) {
            setHintError('Pick different points');
            return;
          }
          setPending({ kind: 'points', refs: [...refs, ref] });
          return;
        }
        case 'intersection': {
          const object = objectId ? safeGetObject(objectId) : null;
          if (!object) {
            setHintError('Click directly on an object');
            return;
          }
          if (!pending || pending.kind !== 'object') {
            if (!isIntersectable(object.kind)) {
              setHintError('Intersection: pick lines, segments or circles');
              return;
            }
            setPending({ kind: 'object', id: object.id });
            return;
          }
          const first = safeGetObject(pending.id);
          if (!first) {
            setHintError('The first picked object no longer exists');
            setPending(null);
            return;
          }
          if (first.id === object.id) {
            setHintError('Pick two different objects');
            return;
          }
          if (!isIntersectable(first.kind) || !isIntersectable(object.kind)) {
            setHintError('Intersection: pick lines, segments or circles');
            return;
          }
          kernel.define(`Intersection(${first.label}, ${object.label})`);
          setPending(null);
          setCursorScreen(null);
          return;
        }
        case 'parallel':
        case 'perpendicular':
        case 'projection': {
          const command =
            tool === 'parallel'
              ? 'Parallel'
              : tool === 'perpendicular'
                ? 'Perpendicular'
                : 'Projection';
          const first = pending?.kind === 'pair' ? pending : null;
          // Resolve this click. Points are magnetic (like in the select
          // tool): a point within the snap radius wins over the object under
          // the cursor, so a point lying on a line stays selectable. When the
          // construction still needs a line, the object under the cursor wins
          // — and a click on a point that lies on a line means that line.
          const snapped = snapPoint(screen);
          const object = objectId ? safeGetObject(objectId) : null;
          let pick: { ref: string; role: 'line' | 'point'; id: string } | null = null;
          if (first?.role === 'line') {
            // A point is needed.
            if (snapped) {
              pick = pointPick(snapped);
            } else if (object?.kind === 'point') {
              pick = pointPick(object.label);
            }
          } else if (first?.role === 'point') {
            // A line or segment is needed.
            if (object && isLineKind(object.kind)) {
              pick = { ref: object.label, role: 'line', id: object.id };
            } else {
              const line = nearestLineWithin(screen, SNAP_RADIUS_PX);
              if (line) {
                pick = { ref: line.label, role: 'line', id: line.id };
              } else if (snapped) {
                pick = pointPick(snapped);
              } else if (object?.kind === 'point') {
                pick = pointPick(object.label);
              }
            }
          } else {
            // First pick: a point near the cursor wins, otherwise the object
            // under the cursor.
            if (snapped) {
              pick = pointPick(snapped);
            } else if (object && isLineKind(object.kind)) {
              pick = { ref: object.label, role: 'line', id: object.id };
            } else if (object?.kind === 'point') {
              pick = pointPick(object.label);
            }
          }
          if (!pick) {
            setHintError(
              first
                ? `${command}: needs exactly one line and one point`
                : `${command}: click a line or segment, then a point`,
            );
            return;
          }
          if (first) {
            if (first.role === pick.role) {
              setHintError(`${command}: needs exactly one line and one point`);
              return;
            }
            if (first.ref === pick.ref) {
              setHintError('Pick two different objects');
              return;
            }
            const [lineRef, pointRef] =
              pick.role === 'line' ? [pick.ref, first.ref] : [first.ref, pick.ref];
            kernel.define(`${command}(${lineRef}, ${pointRef})`);
            setPending(null);
            setCursorScreen(null);
            return;
          }
          setPending({ kind: 'pair', id: pick.id, ref: pick.ref, role: pick.role });
          return;
        }
        case 'bisector': {
          // Point-point-point: for the bisector of ∠ABC click A, then B
          // (the vertex), then C — the click order is exactly the
          // Bisector(...) argument order (the vertex is the middle point,
          // as in the angle measurement tool).
          if (!pending || pending.kind !== 'points') {
            setPending({ kind: 'points', refs: [ensurePoint(screen)] });
            return;
          }
          const ref = ensurePoint(screen);
          if (pending.refs.includes(ref)) {
            setHintError('Pick three different points');
            return;
          }
          const refs = [...pending.refs, ref];
          if (refs.length < 3) {
            setPending({ kind: 'points', refs });
            return;
          }
          kernel.define(`Bisector(${refs.join(', ')})`);
          setPending(null);
          setCursorScreen(null);
          return;
        }
        case 'rotate':
        case 'homothety': {
          // While the popover is open it is modal: Add, Cancel or Esc.
          if (transformDraft) return;
          if (!pending || pending.kind !== 'points' || pending.refs.length !== 1) {
            setPending({ kind: 'points', refs: [ensurePoint(screen)] });
            return;
          }
          const point = pending.refs[0];
          const center = ensurePoint(screen);
          if (center === point) {
            setHintError('Pick two different points');
            return;
          }
          // Both points placed: ask for the angle or the ratio.
          setPending(null);
          setTransformDraft({
            x: screen.x,
            y: screen.y,
            transform: { kind: tool, point, center },
          });
          return;
        }
        case 'slider': {
          // Open the declaration popover at the click position; the slider
          // itself joins the canvas overlay stack once confirmed.
          setSliderDraft({ x: screen.x, y: screen.y });
          return;
        }
        case 'text': {
          // Open the formula popover at the click position; the box is
          // anchored in world coordinates, so it stays on the figure when
          // the view pans or zooms.
          setTextDraft({
            x: screen.x,
            y: screen.y,
            anchor: screenToWorld(screen, viewport, size),
          });
          return;
        }
        case 'select':
          return; // selection/pan/drag is handled by the select flow
      }
    } catch (err) {
      setHintError(err instanceof Error ? err.message : String(err));
      setPending(null);
      setCursorScreen(null);
    }
  };

  // --- interaction layer: screen events → kernel commands ------------------

  const screenPointOf = (event: { clientX: number; clientY: number }) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const findObjectId = (target: EventTarget | null): string | null => {
    const el = target instanceof Element ? target.closest('[data-object-id]') : null;
    return el?.getAttribute('data-object-id') ?? null;
  };

  /** Nearest point within `radius` px of `screen` — the drag magnet.
   * By default only *movable* points qualify: free points and points
   * attached to an object (slid along it with moveAttachedPoint). Other
   * dependent points are fixed by their definition and never grabbed (but
   * can still be targeted by the context menu, e.g. for renaming). */
  const nearestPointWithin = (screen: ScreenPoint, radius: number, movableOnly = true): GeoObject | null => {
    let best: GeoObject | null = null;
    let bestDist = radius;
    for (const object of objectsOnCanvas()) {
      if (object.kind !== 'point') continue;
      if (movableOnly && object.deps.length > 0 && !kernel.canMoveAlong(object)) continue;
      const s = worldToScreen(object.value as Point2, viewport, size);
      const d = Math.hypot(s.x - screen.x, s.y - screen.y);
      if (d <= bestDist) {
        bestDist = d;
        best = object;
      }
    }
    return best;
  };

  const updateReadout = (point: ScreenPoint) => {
    const el = readoutRef.current;
    if (!el) return;
    const world = screenToWorld(point, viewport, size);
    el.textContent = `x: ${formatCoord(world.x)}   y: ${formatCoord(world.y)}`;
  };

  /**
   * The nearest circle within `radius` px of `screen` — or null. The
   * distance is measured to the circle's stroke (|distance to center −
   * radius|), so a click near the circle itself counts, not near its
   * center. Used by the point tool to attach a point to a clicked circle.
   */
  const nearestCircleWithin = (screen: ScreenPoint, radius: number): GeoObject | null => {
    const world = screenToWorld(screen, viewport, size);
    let best: GeoObject | null = null;
    let bestDist = radius / viewport.scale;
    for (const object of objectsOnCanvas()) {
      if (object.kind !== 'circle') continue;
      const c = object.value as Circle2;
      const distance = Math.abs(Math.hypot(world.x - c.center.x, world.y - c.center.y) - c.radius);
      if (distance <= bestDist) {
        bestDist = distance;
        best = object;
      }
    }
    return best;
  };

  /**
   * All lines (not segments) within `radius` px of `screen`, closest
   * first. Lines are infinite, so the distance is measured to the whole
   * line. Used by the point tool to attach a point to a line it clicks on.
   */
  const linesWithin = (screen: ScreenPoint, radius: number): GeoObject[] => {
    const world = screenToWorld(screen, viewport, size);
    const maxDist = radius / viewport.scale;
    const found: { object: GeoObject; distance: number }[] = [];
    for (const object of objectsOnCanvas()) {
      if (object.kind !== 'line') continue;
      const l = object.value as Line2;
      const norm = Math.hypot(l.a, l.b);
      if (norm === 0) continue;
      const distance = Math.abs(l.a * world.x + l.b * world.y - l.c) / norm;
      if (distance <= maxDist) found.push({ object, distance });
    }
    found.sort((first, second) => first.distance - second.distance);
    return found.map((entry) => entry.object);
  };

  /**
   * The object whose label is under `screen`, if any. Labels have no DOM
   * hit area (they must not block clicks on the geometry below), so the
   * select tool hit-tests them geometrically from the rendered primitives.
   * The SVG text anchor is the baseline start: glyphs extend right from x
   * and mostly up from y.
   */
  const findLabelAt = (screen: ScreenPoint): string | null => {
    for (const renderedObject of rendered) {
      for (const primitive of renderedObject.primitives) {
        if (primitive.type !== 'label') continue;
        const width = primitive.text.length * LABEL_CHAR_WIDTH_PX;
        // Start-anchored text extends right from the position; middle-
        // anchored text (measurement labels) is centered on it.
        const stacked = primitive.runs?.some((run) => run.fraction) ? LABEL_FONT_PX / 2 : 0;
        const left = primitive.anchor === 'middle' ? -width / 2 : 0;
        const dx = screen.x - primitive.position.x;
        const dy = screen.y - primitive.position.y;
        if (
          dx >= left - LABEL_HIT_SLACK_LEFT &&
          dx <= left + width + LABEL_HIT_SLACK_RIGHT &&
          dy >= -(LABEL_FONT_PX + stacked + LABEL_HIT_SLACK_TOP) &&
          dy <= LABEL_FONT_DESCENT_PX + stacked + LABEL_HIT_SLACK_BOTTOM
        ) {
          return renderedObject.id;
        }
      }
    }
    return null;
  };

  /** The offset of a label that is not dragged yet but drawn off its origin. */
  const shownLabelOffset = (objectId: string): { dx: number; dy: number } | undefined => {
    const primitives = rendered.find(({ id }) => id === objectId)?.primitives ?? [];
    for (const primitive of primitives) {
      if (primitive.type === 'label') return primitive.dragOffset;
    }
  };

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    setSnapPreviewScreen(null);
    const point = screenPointOf(event);

    if (tool !== 'select') {
      // Construction tools: a press is a potential click. Dragging cancels
      // the click — and never pans — so the view can never shift under a
      // construction click, however jittery the pointer is.
      dragRef.current = {
        mode: 'tool',
        objectId: findObjectId(event.target),
        startScreen: point,
        startViewport: viewport,
        moved: false,
      };
      return;
    }

    svgRef.current?.setPointerCapture(event.pointerId);
    // Priority: a label under the cursor is dragged (repositioned), then
    // the point magnet moves a point, otherwise the canvas pans.
    const labelObjectId = findLabelAt(point);
    if (labelObjectId) {
      const labelObject = safeGetObject(labelObjectId);
      if (labelObject) {
        // The whole drag is one undo step (transaction), like a point drag.
        kernel.beginTransaction();
        dragRef.current = {
          mode: 'label',
          objectId: labelObject.id,
          startScreen: point,
          startViewport: viewport,
          startOffset: labelObject.labelOffset ??
            shownLabelOffset(labelObject.id) ?? { dx: 0, dy: 0 },
          moved: false,
        };
        onSelect(labelObject.id);
        return;
      }
    }
    const objectId = findObjectId(event.target);
    // Magnet: a point within the grab radius wins, even when another
    // object's hit area is on top (e.g. a line crossing near the point).
    const nearPoint = nearestPointWithin(point, POINT_GRAB_RADIUS_PX);
    const resolvedId = nearPoint ? nearPoint.id : objectId;
    const object = resolvedId ? safeGetObject(resolvedId) : null;
    const attached =
      object !== null && object.kind === 'point' && object.deps.length > 0;
    if (
      object &&
      object.kind === 'point' &&
      (object.deps.length === 0 || kernel.canMoveAlong(object))
    ) {
      // Dragging a point moves it (and recomputes its dependents); an
      // attached point slides along the object it is attached to.
      // The whole drag is one undo step (transaction).
      kernel.beginTransaction();
      dragRef.current = {
        mode: 'point',
        objectId: object.id,
        attached,
        startScreen: point,
        startViewport: viewport,
        moved: false,
      };
      onSelect(object.id);
      setDraggingPointId(object.id);
    } else {
      dragRef.current = {
        mode: 'pan',
        objectId,
        startScreen: point,
        startViewport: viewport,
        moved: false,
      };
    }
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const point = screenPointOf(event);
    const drag = dragRef.current;

    if (!drag) {
      setHoveredId(findObjectId(event.target));
      updateReadout(point);
      if (tool === 'select') {
        // Highlight the point that a press would grab (magnet feedback).
        const near = nearestPointWithin(point, POINT_GRAB_RADIUS_PX);
        setSnapTargetId(near ? near.id : null);
        setSnapPreviewScreen(null);
      } else {
        // Ghost marker showing where a new point would land — only for
        // tools that actually place points; tools that click existing
        // objects would make it misleading. The area tool is excluded:
        // its first click picks an existing point or a circle, never
        // places a new one.
        const landing = worldToScreen(
          gridSnapWorld(screenToWorld(point, viewport, size)),
          viewport,
          size,
        );
        setSnapPreviewScreen(
          pending || !POINT_PLACING_TOOLS.has(tool) || tool === 'area' ? null : landing,
        );
        // A click near an existing point reuses it instead of creating a
        // new one — highlight that point so the snap is visible (only for
        // tools that use points at all).
        if (POINT_USING_TOOLS.has(tool)) {
          const near = nearestPointWithin(point, SNAP_RADIUS_PX, false);
          setSnapTargetId(near ? near.id : null);
        } else {
          setSnapTargetId(null);
        }
        if (
          pending &&
          (tool === 'line' ||
            tool === 'segment' ||
            tool === 'midpoint' ||
            tool === 'circle' ||
            tool === 'circle3' ||
            tool === 'angle' ||
            tool === 'area')
        ) {
          setCursorScreen(landing); // rubber-band / circle preview follows the cursor
        }
      }
      return;
    }

    updateReadout(point);

    if (drag.mode === 'label' && drag.objectId && drag.startOffset) {
      // Reposition the label: the stored offset follows the pointer.
      kernel.setLabelOffset(drag.objectId, {
        dx: drag.startOffset.dx + (point.x - drag.startScreen.x),
        dy: drag.startOffset.dy + (point.y - drag.startScreen.y),
      });
      drag.moved = true;
      return;
    }

    if (drag.mode === 'point' && drag.objectId) {
      const world = screenToWorld(point, viewport, size);
      if (drag.attached) {
        // An attached point slides along its object (a segment clamps the
        // slide to its endpoints).
        kernel.moveAttachedPoint(drag.objectId, world.x, world.y);
      } else {
        kernel.movePoint(drag.objectId, world.x, world.y);
      }
      drag.moved = true;
      return;
    }

    const dx = point.x - drag.startScreen.x;
    const dy = point.y - drag.startScreen.y;
    const threshold = drag.mode === 'tool' ? TOOL_CLICK_THRESHOLD_PX : CLICK_THRESHOLD_PX;
    if (Math.abs(dx) + Math.abs(dy) > threshold) {
      drag.moved = true;
    }
    if (drag.mode === 'tool') {
      // Construction tools never pan: a drag simply cancels the click.
      return;
    }
    if (drag.moved) {
      setPanning(true);
      setViewport(panBy(drag.startViewport, { x: dx, y: dy }));
    }
  };

  const endDrag = (event: ReactPointerEvent<SVGSVGElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    setDraggingPointId(null);
    if (drag?.mode === 'point' || drag?.mode === 'label') kernel.endTransaction();
    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }
    if (!drag || cancelled) return;
    if (drag.moved) return;
    if (tool === 'select') {
      // Click without movement: select the object under the pointer (or clear).
      onSelect(drag.objectId);
    } else {
      handleToolClick(screenPointOf(event), drag.objectId);
    }
  };

  const zoomByButton = (factor: number) => {
    setViewport((vp) => zoomAt(vp, factor, { x: size.width / 2, y: size.height / 2 }, size));
  };

  const fitView = () => {
    setViewport(fitToObjects(kernel.listObjects(), size) ?? DEFAULT_VIEWPORT);
  };

  const handleClear = () => {
    if (window.confirm('Delete all objects? (You can undo this.)')) {
      kernel.clear();
    }
  };

  // --- context menu (right-click on an object) -----------------------------

  /**
   * Open the right-click menu for an object at the event's screen
   * position. Shared by the SVG's contextmenu handler and the HTML
   * overlays (formula boxes, sliders), whose right-clicks never reach
   * the SVG itself.
   */
  const openContextMenuFor = (
    objectId: string,
    event: { clientX: number; clientY: number },
  ): void => {
    const object = safeGetObject(objectId);
    if (!object) {
      closeContextMenu();
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    setContextMenu({
      x: rect ? event.clientX - rect.left : event.clientX,
      y: rect ? event.clientY - rect.top : event.clientY,
      objectId: object.id,
    });
    setRenaming(false);
    setRenameError(null);
    onSelect(object.id);
  };

  const onContextMenu = (event: ReactMouseEvent<SVGSVGElement>) => {
    event.preventDefault();
    const point = screenPointOf(event);
    const objectId =
      findObjectId(event.target) ?? nearestPointWithin(point, POINT_GRAB_RADIUS_PX, false)?.id ?? null;
    if (objectId) {
      openContextMenuFor(objectId, event);
    } else {
      closeContextMenu();
    }
  };

  const startRename = () => {
    if (!contextMenu) return;
    const object = safeGetObject(contextMenu.objectId);
    if (!object) return;
    setRenameDraft(object.label);
    setRenameError(null);
    setRenaming(true);
  };

  const commitRename = () => {
    if (!contextMenu) return;
    try {
      kernel.rename(contextMenu.objectId, renameDraft.trim());
      closeContextMenu();
    } catch (err) {
      // Stay open so the user can fix the name.
      setRenameError(err instanceof Error ? err.message : String(err));
    }
  };

  /** Toggle the canvas visibility of the menu's object. */
  const toggleHide = () => {
    if (!contextMenu) return;
    const object = safeGetObject(contextMenu.objectId);
    if (!object) return;
    kernel.setHidden(object.id, !object.hidden);
    closeContextMenu();
  };

  /** Delete the menu's object — dependents go with it (undoable). */
  const deleteObject = () => {
    if (!contextMenu) return;
    try {
      kernel.removeObject(contextMenu.objectId);
    } catch {
      // The object is already gone; nothing to delete.
    }
    closeContextMenu();
  };

  const pendingPointScreen =
    pending?.kind === 'points' ? refScreen(pending.refs[pending.refs.length - 1]) : null;
  const pickedId =
    pending !== null && (pending.kind === 'object' || pending.kind === 'pair')
      ? pending.id
      : null;

  // The points clicked so far, marked until the construction is complete.
  const pickedRefs = transformDraft
    ? [transformDraft.transform.point, transformDraft.transform.center]
    : pending?.kind === 'points'
      ? pending.refs
      : [];
  const pickedPoints = pickedRefs.map(refScreen).filter((point) => point !== null);

  // Dashed preview of the circle through the two picked points and the
  // cursor (three-point circle tool, second point already placed).
  const circle3Preview = (() => {
    if (
      tool !== 'circle3' ||
      pending?.kind !== 'points' ||
      pending.refs.length !== 2 ||
      !cursorScreen
    ) {
      return null;
    }
    const first = refWorld(pending.refs[0]);
    const second = refWorld(pending.refs[1]);
    if (!first || !second) return null;
    const preview = circumcirclePreview(
      first,
      second,
      screenToWorld(cursorScreen, viewport, size),
    );
    if (!preview) return null;
    return {
      center: worldToScreen(preview.center, viewport, size),
      radius: preview.radius * viewport.scale,
    };
  })();

  // Rubber band preview: the segment and midpoint tools preview the
  // segment from the last placed point to the cursor; the line tool
  // previews the full (infinite) line through them, clipped to the
  // viewport — so the preview looks like the line it will create.
  const rubberBand = (() => {
    if (pendingPointScreen === null || cursorScreen === null) return null;
    // The area tool previews its polygon as a full polyline (polygonPreview
    // below), not as a single rubber-band segment.
    if (tool === 'segment' || tool === 'midpoint') {
      return { a: pendingPointScreen, b: cursorScreen };
    }
    if (tool !== 'line') return null;
    const first = screenToWorld(pendingPointScreen, viewport, size);
    const second = screenToWorld(cursorScreen, viewport, size);
    if (first.x === second.x && first.y === second.y) return null; // no direction yet
    const clipped = clipLineToBounds(
      lineThrough(first, second),
      worldBounds(viewport, size),
    );
    if (!clipped) return null;
    return {
      a: worldToScreen(clipped[0], viewport, size),
      b: worldToScreen(clipped[1], viewport, size),
    };
  })();

  // Dashed outline of the polygon being built (area tool, polygon mode), or
  // the arms of the angle being measured: the placed vertices in order, plus the rubber-band edge to the cursor.
  // A polyline — not just the last edge — so every edge between clicked
  // points stays visible until the polygon is complete, even when some of
  // its sides have no drawn geometry of their own.
  const polygonPreview = (() => {
    if ((tool !== 'area' && tool !== 'angle') || pending?.kind !== 'points' || cursorScreen === null) return null;
    const points: ScreenPoint[] = [];
    for (const ref of pending.refs) {
      const s = refScreen(ref);
      if (s) points.push(s);
    }
    if (points.length === 0) return null;
    points.push(cursorScreen);
    return points;
  })();

  return (
    <div className="canvas-panel" ref={containerRef}>
      <svg
        ref={svgRef}
        className={`canvas-svg${panning ? ' panning' : ''}${draggingPointId ? ' point-dragging' : ''}${tool !== 'select' ? ' building' : ''}`}
        width={size.width}
        height={size.height}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => endDrag(event, false)}
        onPointerCancel={(event) => endDrag(event, true)}
        onContextMenu={onContextMenu}
        onPointerLeave={() => {
          setHoveredId(null);
          setSnapTargetId(null);
          setSnapPreviewScreen(null);
        }}
      >
        {showGrid && (
          <g className="grid-layer">
            {grid.vertical.map((line, i) => (
              <line
                key={`v${i}`}
                className={`grid-line ${line.tier}`}
                x1={line.screen}
                y1={0}
                x2={line.screen}
                y2={size.height}
              />
            ))}
            {grid.horizontal.map((line, i) => (
              <line
                key={`h${i}`}
                className={`grid-line ${line.tier}`}
                x1={0}
                y1={line.screen}
                x2={size.width}
                y2={line.screen}
              />
            ))}
            {grid.yAxisX !== null && (
              <line className="axis" x1={grid.yAxisX} y1={0} x2={grid.yAxisX} y2={size.height} />
            )}
            {grid.xAxisY !== null && (
              <line className="axis" x1={0} y1={grid.xAxisY} x2={size.width} y2={grid.xAxisY} />
            )}
            {grid.vertical.map((line, i) =>
              line.tier === 'major' && line.world !== 0 ? (
                <text
                  key={`vl${i}`}
                  className="axis-label"
                  textAnchor="middle"
                  x={line.screen}
                  y={
                    grid.xAxisY !== null
                      ? clamp(grid.xAxisY + 16, 14, size.height - 6)
                      : size.height - 8
                  }
                >
                  {formatDisplay(line.world)}
                </text>
              ) : null,
            )}
            {grid.horizontal.map((line, i) =>
              line.tier === 'major' && line.world !== 0 ? (
                <text
                  key={`hl${i}`}
                  className="axis-label"
                  x={grid.yAxisX !== null ? clamp(grid.yAxisX + 6, 6, size.width - 36) : 6}
                  y={line.screen + 4}
                >
                  {formatDisplay(line.world)}
                </text>
              ) : null,
            )}
          </g>
        )}

        {/* Below the objects, so that it is a glow around the points. */}
        {pickedPoints.map((point, i) => (
          <circle key={`picked${i}`} className="picked-point" cx={point.x} cy={point.y} r={10} />
        ))}

        {drawOrder.map((renderedObject) => (
          <g
            key={renderedObject.id}
            data-object-id={renderedObject.id}
            className={[
              'object',
              `kind-${renderedObject.kind}`,
              renderedObject.kind === 'point' && movablePointIds.has(renderedObject.id)
                ? 'movable-point'
                : '',
              renderedObject.id === selectedId ? 'selected' : '',
              renderedObject.id === hoveredId ? 'hovered' : '',
              renderedObject.id === snapTargetId ? 'snap-target' : '',
              renderedObject.id === pickedId ? 'picked' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {/* Below the shapes: hovering or selecting colors the hit
                areas as a glow, and the line keeps its own color. */}
            {hitShapes(renderedObject.primitives)}
            <g style={renderedObject.lineStyle && drawingStyle(renderedObject.lineStyle)}>
              {renderedObject.primitives.map((primitive, i) => (
                <PrimitiveShape key={i} primitive={primitive} />
              ))}
            </g>
          </g>
        ))}

        {/* Tool previews (rubber band / circle radius) */}
        {rubberBand && (
          <line
            className="tool-preview"
            x1={rubberBand.a.x}
            y1={rubberBand.a.y}
            x2={rubberBand.b.x}
            y2={rubberBand.b.y}
          />
        )}
        {polygonPreview && (
          <polyline className="tool-preview" points={pointsAttr(polygonPreview)} fill="none" />
        )}
        {tool === 'circle' && pendingPointScreen && cursorScreen && (
          <circle
            className="tool-preview"
            cx={pendingPointScreen.x}
            cy={pendingPointScreen.y}
            r={Math.hypot(
              cursorScreen.x - pendingPointScreen.x,
              cursorScreen.y - pendingPointScreen.y,
            )}
            fill="none"
          />
        )}
        {circle3Preview && (
          <circle
            className="tool-preview"
            cx={circle3Preview.center.x}
            cy={circle3Preview.center.y}
            r={circle3Preview.radius}
            fill="none"
          />
        )}
        {snapPreviewScreen && !pending && tool !== 'select' && (
          <circle
            className="snap-preview"
            cx={snapPreviewScreen.x}
            cy={snapPreviewScreen.y}
            r={6}
            fill="none"
          />
        )}
      </svg>

      <div className="tool-toolbar">
        {TOOLS.map((t) => {
          const group = GROUP_OF_TOOL.get(t.id);
          if (group) {
            // Grouped tools render once, at the position of the group's
            // first member: a main button plus a hover-revealed flyout.
            if (group.tools[0] !== t.id) return null;
            return (
              <ToolGroup key={group.id} tools={group.tools} tool={tool} onSwitch={switchTool} />
            );
          }
          return (
            <button
              key={t.id}
              type="button"
              className={tool === t.id ? 'active' : ''}
              title={t.title}
              onClick={() => switchTool(t.id)}
            >
              {t.icon}
            </button>
          );
        })}
        <div className="toolbar-separator" />
        <button
          type="button"
          className={showGrid ? 'active' : ''}
          onClick={() => setShowGrid((value) => !value)}
          title={
            showGrid
              ? 'Grid: ON — grid lines, axes and axis labels are visible'
              : 'Grid: OFF — hide the grid, axes and axis labels'
          }
        >
          ⊞
        </button>
        <button
          type="button"
          className={snapToGrid ? 'active' : ''}
          onClick={() => setSnapToGrid((value) => !value)}
          title={
            snapToGrid
              ? 'Grid snap: ON — new points land on grid intersections (integer coordinates when the minor step is ≥ 1)'
              : 'Grid snap: OFF — new points land exactly under the cursor'
          }
        >
          ▦
        </button>
      </div>

      <div className="canvas-toolbar">
        <button type="button" onClick={() => zoomByButton(1.25)} title="Zoom in">
          +
        </button>
        <button type="button" onClick={() => zoomByButton(0.8)} title="Zoom out">
          −
        </button>
        <button type="button" onClick={fitView} title="Fit view to objects">
          ⤢
        </button>
        <div className="toolbar-separator" />
        <button
          type="button"
          onClick={() => kernel.undo()}
          disabled={!kernel.canUndo()}
          title="Undo (Ctrl+Z)"
        >
          ↶
        </button>
        <button
          type="button"
          onClick={() => kernel.redo()}
          disabled={!kernel.canRedo()}
          title="Redo (Ctrl+Shift+Z)"
        >
          ↷
        </button>
        <button
          type="button"
          onClick={handleClear}
          disabled={rendered.length === 0}
          title="Clear all objects (undoable)"
        >
          🗑
        </button>
      </div>

      {tool !== 'select' && (
        <div className={`tool-hint${hintError ? ' error' : ''}`}>{hintError ?? hintFor(tool)}</div>
      )}
      <div className="cursor-readout" ref={readoutRef} />

      {contextMenu && <ContextMenuHost
        menu={contextMenu}
        renaming={renaming}
        renameDraft={renameDraft}
        renameError={renameError}
        menuRef={menuRef}
        size={size}
        onRename={startRename}
        onRenameDraft={setRenameDraft}
        onRenameCommit={commitRename}
        onToggleHide={toggleHide}
        onDelete={deleteObject}
        onClose={closeContextMenu}
      />}

      {/* Slider widgets (canvas overlay) and the declaration popovers. */}
      <SliderOverlay
        selectedId={selectedId}
        onSelect={onSelect}
        size={size}
        onContextMenu={openContextMenuFor}
      />
      {sliderDraft && (
        <SliderDraft position={sliderDraft} size={size} onDone={() => setSliderDraft(null)} />
      )}
      {transformDraft && (
        <TransformDraft
          position={{ x: transformDraft.x, y: transformDraft.y }}
          size={size}
          transform={transformDraft.transform}
          onDone={() => setTransformDraft(null)}
        />
      )}
      {/* Formula boxes (canvas overlay) and the text declaration popover. */}
      <TextOverlay
        viewport={viewport}
        size={size}
        selectedId={selectedId}
        onSelect={onSelect}
        onContextMenu={openContextMenuFor}
      />
      {textDraft && (
        <TextDraft
          position={{ x: textDraft.x, y: textDraft.y }}
          size={size}
          anchor={textDraft.anchor}
          onDone={() => setTextDraft(null)}
        />
      )}
    </div>
  );
}

/**
 * A toolbar button grouping related tools: the main button shows the
 * currently selected tool (glyph + active state); hovering — or keyboard
 * focusing — the group reveals the other tools in a flyout that extends to
 * the right. When the flyout retracts, the selection stays visible on the
 * main button.
 */
function ToolGroup({
  tools,
  tool,
  onSwitch,
}: {
  tools: ToolId[];
  tool: ToolId;
  onSwitch: (next: ToolId) => void;
}) {
  const selected = tools.includes(tool) ? tool : tools[0];
  const others = tools.filter((t) => t !== selected);
  return (
    <div className="tool-group">
      <button
        type="button"
        className={tool === selected ? 'active' : ''}
        title={defFor(selected).title}
        onClick={() => onSwitch(selected)}
      >
        {defFor(selected).icon}
      </button>
      <div className="tool-group-sub">
        {others.map((t) => (
          <button
            key={t}
            type="button"
            className={tool === t ? 'active' : ''}
            title={defFor(t).title}
            onClick={() => onSwitch(t)}
          >
            {defFor(t).icon}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The small right-click menu shown over an object: Rename, Hide/Show, the
 * line style and Delete (Delete cascades to dependent objects; both are undoable).
 */
function ContextMenuHost({
  menu,
  renaming,
  renameDraft,
  renameError,
  menuRef,
  size,
  onRename,
  onRenameDraft,
  onRenameCommit,
  onToggleHide,
  onDelete,
  onClose,
}: {
  menu: ContextMenu;
  renaming: boolean;
  renameDraft: string;
  renameError: string | null;
  menuRef: RefObject<HTMLDivElement | null>;
  size: Size;
  onRename: () => void;
  onRenameDraft: (value: string) => void;
  onRenameCommit: () => void;
  onToggleHide: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const object = safeGetObject(menu.objectId);
  if (!object) return null;
  const styled = hasLineStyle(object);
  const isAngle = object.measurement === 'angle';
  // Keep the menu inside the canvas panel (title + three items and the line
  // style, or the rename input).
  const left = Math.max(0, Math.min(menu.x, size.width - (isAngle ? 256 : styled ? 200 : 170)));
  const top = Math.max(0, Math.min(menu.y, size.height - (renaming ? 150 : isAngle ? 340 : styled ? 240 : 128)));

  return (
    <div
      className="context-menu"
      ref={menuRef}
      style={{ left, top }}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="context-menu-title" title={object.definition}>
        {object.label} <span className="context-menu-kind">({object.kind})</span>
      </div>
      {renaming ? (
        <div className="context-rename">
          <input
            className="context-rename-input"
            value={renameDraft}
            autoFocus
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => onRenameDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onRenameCommit();
              if (event.key === 'Escape') onClose();
            }}
          />
          {renameError && <div className="context-error">{renameError}</div>}
        </div>
      ) : (
        <div className="context-menu-items">
          <button type="button" onClick={onRename} title="Rename this object">
            Rename
          </button>
          <button
            type="button"
            onClick={onToggleHide}
            title={
              object.hidden
                ? 'Show this object on the canvas'
                : 'Hide this object on the canvas (manage it from the algebra pane)'
            }
          >
            {object.hidden ? 'Show' : 'Hide'}
          </button>
          {styled && <LineStyleControls object={object} />}
          <button
            type="button"
            className="danger"
            onClick={onDelete}
            title="Delete this object and everything that depends on it (undoable)"
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

/** The line style for a group of shapes; `--drawing` is for filled dots. */
function drawingStyle(style: LineStyle): CSSProperties {
  const css = svgLineStyle(style);
  return { ...css, '--drawing': css.stroke } as CSSProperties;
}

function pointsAttr(points: { x: number; y: number }[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

function PrimitiveShape({ primitive }: { primitive: Primitive }) {
  switch (primitive.type) {
    case 'segment':
      return (
        <line
          className="shape"
          x1={primitive.a.x}
          y1={primitive.a.y}
          x2={primitive.b.x}
          y2={primitive.b.y}
        />
      );
    case 'polyline':
      return <polyline className="shape" points={pointsAttr(primitive.points)} fill="none" />;
    case 'polygon':
      // A filled area mark — the measured polygon's region.
      return <polygon className="shape area-fill" points={pointsAttr(primitive.points)} />;
    case 'circle':
      return (
        <circle
          className={primitive.filled ? 'shape area-fill' : 'shape'}
          cx={primitive.center.x}
          cy={primitive.center.y}
          r={primitive.radius}
          fill={primitive.filled ? undefined : 'none'}
        />
      );
    case 'dot':
      return (
        <circle
          className="shape dot"
          cx={primitive.center.x}
          cy={primitive.center.y}
          r={primitive.radius}
        />
      );
    case 'label':
      if (primitive.runs) {
        return <LabelMath runs={primitive.runs} {...primitive.position} />;
      }
      return (
        <text
          className="object-label"
          x={primitive.position.x}
          y={primitive.position.y}
          textAnchor={primitive.anchor ?? 'start'}
        >
          {primitive.text}
        </text>
      );
  }
}

/** Invisible, fat hit areas so thin strokes are easy to grab. */
function hitShapes(primitives: Primitive[]) {
  return primitives.map((primitive, i) => {
    switch (primitive.type) {
      case 'segment':
        return (
          <line
            key={`hit${i}`}
            className="hit"
            x1={primitive.a.x}
            y1={primitive.a.y}
            x2={primitive.b.x}
            y2={primitive.b.y}
            strokeWidth={12}
          />
        );
      case 'polyline':
        if (primitive.passive) return null;
        return (
          <polyline
            key={`hit${i}`}
            className="hit"
            points={pointsAttr(primitive.points)}
            strokeWidth={12}
          />
        );
      case 'polygon':
        // The filled region must not swallow clicks meant for the
        // geometry below — like labels, area marks have no hit area.
        return null;
      case 'circle':
        if (primitive.filled) return null; // same: no hit area for the disc
        return (
          <circle
            key={`hit${i}`}
            className="hit"
            cx={primitive.center.x}
            cy={primitive.center.y}
            r={primitive.radius}
            strokeWidth={12}
          />
        );
      case 'dot':
        if (primitive.passive) return null;
        return (
          <circle
            key={`hit${i}`}
            className="hit-dot"
            cx={primitive.center.x}
            cy={primitive.center.y}
            r={10}
          />
        );
      case 'label':
        return null;
    }
  });
}