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
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { circumcircle, formatNumber, type GeoObject, type ObjectKind, type Point2 } from 'kernel';
import {
  buildGrid,
  fitToObjects,
  gridSnapStep,
  panBy,
  renderObjects,
  screenToWorld,
  snapToStep,
  worldToScreen,
  zoomAt,
  type Primitive,
  type ScreenPoint,
  type Size,
  type Viewport,
} from 'renderer';
import { getKernelVersion, kernel, subscribeKernel } from '../kernelStore';

const DEFAULT_VIEWPORT: Viewport = { centerX: 0, centerY: 1, scale: 50 };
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
  | 'midpoint'
  | 'parallel'
  | 'perpendicular';

/** State of a partially completed construction. */
type Pending =
  | { kind: 'points'; refs: string[] }
  | { kind: 'object'; id: string };

interface ToolDef {
  id: ToolId;
  glyph: string;
  title: string;
  hint: string;
}

const TOOLS: ToolDef[] = [
  {
    id: 'select',
    glyph: '➤',
    title: 'Select / Move — drag points, drag empty space to pan',
    hint: '',
  },
  { id: 'point', glyph: '•', title: 'Point — click to place a point', hint: 'Point: click to place' },
  { id: 'line', glyph: '╱', title: 'Line — click two points', hint: 'Line: click two points' },
  {
    id: 'segment',
    glyph: '▬',
    title: 'Segment — click two endpoints',
    hint: 'Segment: click two endpoints',
  },
  {
    id: 'circle',
    glyph: '○',
    title: 'Circle — click the center, then a point on the circle',
    hint: 'Circle: click center, then a point on the circle',
  },
  {
    id: 'circle3',
    glyph: '◉',
    title: 'Circle through three points — click three points',
    hint: 'Circle through three points: click three points',
  },
  {
    id: 'intersection',
    glyph: '∩',
    title: 'Intersection — click two lines or circles',
    hint: 'Intersection: click two lines or circles',
  },
  {
    id: 'midpoint',
    glyph: '⊙',
    title: 'Midpoint — click two points, or click a segment',
    hint: 'Midpoint: click two points, or click a segment',
  },
  {
    id: 'parallel',
    glyph: '∥',
    title: 'Parallel — click a line, then a point',
    hint: 'Parallel: click a line, then a point',
  },
  {
    id: 'perpendicular',
    glyph: '⊥',
    title: 'Perpendicular — click a line, then a point',
    hint: 'Perpendicular: click a line, then a point',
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
  { id: 'lines', tools: ['line', 'segment'] },
  { id: 'circles', tools: ['circle', 'circle3'] },
];

const GROUP_OF_TOOL = new Map<ToolId, { id: string; tools: ToolId[] }>();
for (const group of TOOL_GROUPS) {
  for (const toolId of group.tools) {
    GROUP_OF_TOOL.set(toolId, group);
  }
}

type DragState = {
  mode: 'pan' | 'point' | 'tool';
  objectId: string | null;
  startScreen: ScreenPoint;
  startViewport: Viewport;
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
  return formatNumber(Math.round(value * 100) / 100);
}

function safeGetObject(idOrLabel: string): GeoObject | null {
  try {
    return kernel.getObject(idOrLabel);
  } catch {
    return null;
  }
}

function isLineOrCircle(kind: ObjectKind): boolean {
  return kind === 'line' || kind === 'circle';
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
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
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
  const rendered = useMemo(
    () =>
      renderObjects(kernel.listObjects(), viewport, size, {
        evalFunction: (object, x) => kernel.evalFunction(object.id, x) as number,
      }),
    [version, viewport, size],
  );

  // Ids of free (independently movable) points; dependent points are fixed.
  const freePointIds = useMemo(() => {
    const ids = new Set<string>();
    for (const object of kernel.listObjects()) {
      if (object.kind === 'point' && object.deps.length === 0) ids.add(object.id);
    }
    return ids;
  }, [version]);

  // --- tool helpers ---------------------------------------------------------

  /**
   * Nearest existing point within the snap radius. Returns an expression
   * reference: a plain label for points, or `Label[i]` (1-based, mathjs
   * style) for individual points of an intersection result.
   */
  const snapPoint = (screen: ScreenPoint): string | null => {
    let bestRef: string | null = null;
    let bestDist = SNAP_RADIUS_PX;
    for (const object of kernel.listObjects()) {
      if (object.kind === 'point') {
        const s = worldToScreen(object.value as Point2, viewport, size);
        const d = Math.hypot(s.x - screen.x, s.y - screen.y);
        if (d <= bestDist) {
          bestDist = d;
          bestRef = object.label;
        }
      } else if (object.kind === 'points') {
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
    const indexed = /^([A-Za-z_][A-Za-z0-9_]*)\[(\d+)\]$/.exec(ref);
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
  };

  /** Execute the active tool's action for a clean click at `screen`. */
  const handleToolClick = (screen: ScreenPoint, objectId: string | null): void => {
    setHintError(null);
    try {
      switch (tool) {
        case 'point': {
          // Clicking an existing point does nothing (no duplicates).
          if (snapPoint(screen)) return;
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
        case 'intersection':
        case 'parallel':
        case 'perpendicular': {
          const command =
            tool === 'intersection'
              ? 'Intersection'
              : tool === 'parallel'
                ? 'Parallel'
                : 'Perpendicular';
          const object = objectId ? safeGetObject(objectId) : null;
          if (!object) {
            setHintError('Click directly on an object');
            return;
          }
          if (!pending || pending.kind !== 'object') {
            const validFirst =
              tool === 'intersection' ? isLineOrCircle(object.kind) : object.kind === 'line' || object.kind === 'point';
            if (!validFirst) {
              setHintError(
                tool === 'intersection'
                  ? 'Intersection: pick lines or circles'
                  : `${command}: pick a line and a point`,
              );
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
          if (tool === 'intersection') {
            if (!isLineOrCircle(first.kind) || !isLineOrCircle(object.kind)) {
              setHintError('Intersection: pick lines or circles');
              return;
            }
          } else {
            const oneLineOnePoint =
              (first.kind === 'line' && object.kind === 'point') ||
              (first.kind === 'point' && object.kind === 'line');
            if (!oneLineOnePoint) {
              setHintError(`${command}: needs exactly one line and one point`);
              return;
            }
          }
          kernel.define(`${command}(${first.label}, ${object.label})`);
          setPending(null);
          setCursorScreen(null);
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
   * By default only *free* points qualify; dependent points are fixed by
   * their definition and never grabbed (but can still be targeted by the
   * context menu, e.g. for renaming). */
  const nearestPointWithin = (screen: ScreenPoint, radius: number, freeOnly = true): GeoObject | null => {
    let best: GeoObject | null = null;
    let bestDist = radius;
    for (const object of kernel.listObjects()) {
      if (object.kind !== 'point') continue;
      if (freeOnly && object.deps.length > 0) continue;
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
    const objectId = findObjectId(event.target);
    // Magnet: a point within the grab radius wins, even when another
    // object's hit area is on top (e.g. a line crossing near the point).
    const nearPoint = nearestPointWithin(point, POINT_GRAB_RADIUS_PX);
    const resolvedId = nearPoint ? nearPoint.id : objectId;
    const object = resolvedId ? safeGetObject(resolvedId) : null;
    if (object && object.kind === 'point' && object.deps.length === 0) {
      // Dragging a point moves it (and recomputes its dependents).
      // The whole drag is one undo step (transaction).
      kernel.beginTransaction();
      dragRef.current = {
        mode: 'point',
        objectId: object.id,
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
        // Ghost marker showing where a new point would land.
        const landing = worldToScreen(
          gridSnapWorld(screenToWorld(point, viewport, size)),
          viewport,
          size,
        );
        setSnapPreviewScreen(pending ? null : landing);
        // A click near an existing point reuses it instead of creating a
        // new one — highlight that point so the snap is visible.
        const near = nearestPointWithin(point, SNAP_RADIUS_PX, false);
        setSnapTargetId(near ? near.id : null);
        if (
          pending &&
          (tool === 'line' ||
            tool === 'segment' ||
            tool === 'midpoint' ||
            tool === 'circle' ||
            tool === 'circle3')
        ) {
          setCursorScreen(landing); // rubber-band / circle preview follows the cursor
        }
      }
      return;
    }

    updateReadout(point);

    if (drag.mode === 'point' && drag.objectId) {
      const world = screenToWorld(point, viewport, size);
      kernel.movePoint(drag.objectId, world.x, world.y);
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
    if (drag?.mode === 'point') kernel.endTransaction();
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

  const onContextMenu = (event: ReactMouseEvent<SVGSVGElement>) => {
    event.preventDefault();
    const point = screenPointOf(event);
    const objectId =
      findObjectId(event.target) ?? nearestPointWithin(point, POINT_GRAB_RADIUS_PX, false)?.id ?? null;
    const object = objectId ? safeGetObject(objectId) : null;
    if (!object) {
      closeContextMenu();
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    setContextMenu({
      x: rect ? event.clientX - rect.left : point.x,
      y: rect ? event.clientY - rect.top : point.y,
      objectId: object.id,
    });
    setRenaming(false);
    setRenameError(null);
    onSelect(object.id);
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

  const pendingPointScreen =
    pending?.kind === 'points' ? refScreen(pending.refs[pending.refs.length - 1]) : null;
  const pickedId = pending?.kind === 'object' ? pending.id : null;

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

  const showRubberBand =
    (tool === 'line' || tool === 'segment' || tool === 'midpoint') &&
    pendingPointScreen !== null &&
    cursorScreen !== null;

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
                  {formatNumber(line.world)}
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
                  {formatNumber(line.world)}
                </text>
              ) : null,
            )}
          </g>
        )}

        {rendered.map((renderedObject) => (
          <g
            key={renderedObject.id}
            data-object-id={renderedObject.id}
            className={[
              'object',
              `kind-${renderedObject.kind}`,
              renderedObject.kind === 'point' && freePointIds.has(renderedObject.id)
                ? 'free-point'
                : '',
              renderedObject.id === selectedId ? 'selected' : '',
              renderedObject.id === hoveredId ? 'hovered' : '',
              renderedObject.id === snapTargetId ? 'snap-target' : '',
              renderedObject.id === pickedId ? 'picked' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {renderedObject.primitives.map((primitive, i) => (
              <PrimitiveShape key={i} primitive={primitive} />
            ))}
            {hitShapes(renderedObject.primitives)}
          </g>
        ))}

        {/* Tool previews (rubber band / circle radius) */}
        {showRubberBand && pendingPointScreen && cursorScreen && (
          <line
            className="tool-preview"
            x1={pendingPointScreen.x}
            y1={pendingPointScreen.y}
            x2={cursorScreen.x}
            y2={cursorScreen.y}
          />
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
              {t.glyph}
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
        onClose={closeContextMenu}
      />}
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
        {defFor(selected).glyph}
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
            {defFor(t).glyph}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The small right-click menu shown over an object. Currently a single
 * Rename action; more entries can be added to `CONTEXT_MENU_ITEMS`-style
 * below as the feature grows.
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
  onClose: () => void;
}) {
  const object = safeGetObject(menu.objectId);
  if (!object) return null;
  // Keep the menu inside the canvas panel.
  const left = Math.max(0, Math.min(menu.x, size.width - 170));
  const top = Math.max(0, Math.min(menu.y, size.height - (renaming ? 120 : 76)));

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
        </div>
      )}
    </div>
  );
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
    case 'circle':
      return (
        <circle
          className="shape"
          cx={primitive.center.x}
          cy={primitive.center.y}
          r={primitive.radius}
          fill="none"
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
      return (
        <text className="object-label" x={primitive.position.x} y={primitive.position.y}>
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
        return (
          <polyline
            key={`hit${i}`}
            className="hit"
            points={pointsAttr(primitive.points)}
            strokeWidth={12}
          />
        );
      case 'circle':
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