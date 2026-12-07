export type { MejiroErrorCode, MejiroWarning, MejiroWarningCode } from '../errors.js';
export { MejiroError } from '../errors.js';
export type { MejiroMessages } from '../i18n.js';
export type { ChapterSource } from '../types.js';
export { DEFAULT_LINE_SPACING } from '../types.js';
export type {
  MenuAnchorRect,
  PageProgressionDirection,
  PageTurnEffect,
  TurnDirection,
} from '../ui-types.js';
export { COMPACT_VIEWPORT_QUERY } from './compact-viewport.js';
export type { GestureAxis, LongPress, SpringInput, VelocityTracker } from './gesture.js';
export {
  AXIS_SLOP_PX,
  createLongPress,
  createVelocityTracker,
  FLING_MIN_PX,
  FLING_SPEED,
  HORIZONTAL_BIAS,
  isSpringSettled,
  LONG_PRESS_MS,
  lockAxis,
  SETTLE_OMEGA,
  SETTLE_REST_PX,
  SETTLE_TIMEOUT_MS,
  springOffset,
  VELOCITY_WINDOW_MS,
} from './gesture.js';
export type { BuildInlineNodesOptions, InlineNode } from './inline-tree.js';
export { buildInlineNodes } from './inline-tree.js';
export type {
  AdjustExclusionSlotsInput,
  BuildColumnSlotsInput,
  CountPageLinesInput,
  FindPhysicalColumnInput,
  HeadingStyle,
  ImageXOffsetInput,
  MeasureOptions,
} from './measures.js';
export {
  adjustExclusionSlots,
  buildColumnSlots,
  buildLineMetrics,
  buildParagraphMeasures,
  countPageLines,
  findPhysicalColumn,
  getImageXOffset,
} from './measures.js';
export type { BoxSize, MenuPosition, PlaceMenuInput } from './menu-placement.js';
export { placeMenu } from './menu-placement.js';
export { buildRenderPage } from './page.js';
export type {
  MejiroPageFurniture,
  PageFurnitureContext,
  PageFurnitureItem,
  PageFurnitureLine,
  PageFurnitureText,
  ResolvedPageFurniture,
} from './page-furniture.js';
export { resolvePageFurniture } from './page-furniture.js';
export type { PageNumberDisplay } from './page-number.js';
export { pageNumberFor } from './page-number.js';
export type {
  ResolveTurnEffectOptions,
  TurnDragInput,
  TurnFrame,
  TurnFrameInput,
  TurnReleaseInput,
} from './page-turn.js';
export {
  applyTurnFrame,
  resolveTurnEffect,
  shouldCommitTurn,
  TURN_BOUNDARY_SWIPE_PX,
  TURN_COMMIT_PROGRESS,
  turnDirectionOfDrag,
  turnFrame,
  turnProgressOfDrag,
} from './page-turn.js';
export type { InlineRenderNode, InlineRenderTag } from './segment-descriptor.js';
export { segmentToInlineNode } from './segment-descriptor.js';
export type { RenderEpubStaticOptions } from './static.js';
export { paragraphClassName, renderEpubStatic } from './static.js';
export type { MejiroTapZones, ResolvedTapZones, TapZoneAction } from './tap-zones.js';
export { resolveTapZones, tapZoneAt } from './tap-zones.js';
export type {
  LineMetric,
  LineMetricsResult,
  RenderEntry,
  RenderLine,
  RenderPage,
  RenderParagraph,
  RenderSegment,
} from './types.js';
