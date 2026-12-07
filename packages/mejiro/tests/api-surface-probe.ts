import type { MejiroReaderPreferences } from '@libraz/mejiro';
import type { BookOptions } from '@libraz/mejiro/book';
import { defineComponent, h, type PropType, type SlotsType, type VNode } from 'vue';

/** Declarations the surface checker is run against to prove each rule reports. */

export interface BadMembers {
  span: number;
  fill?: boolean;
  peek(): number;
  notesButton: string;
  notesTitle: string;
  notesEmpty: string;
  selectionFind: string;
  excerptLength: number;
  pagesLeft: number;
  remainingPages: number;
}

export interface GoodMembers {
  pageWidth: number;
  fullBleed?: boolean;
  itemAt(index: number): number;
  annotationsButton: string;
  selectionSearch: string;
  contextLength: number;
  remainingPageCount: number;
  remainingPages: string;
}

export function badSpanParam(span: number): string {
  return String(span);
}

export const BadProps = defineComponent({
  props: {
    span: { type: Number, required: true },
    fill: { type: Boolean as PropType<boolean>, default: false },
  },
});

export const GoodProps = defineComponent({
  props: { pageWidth: { type: Number, required: true }, fullBleed: Boolean },
});

export function matches(value: string): boolean {
  return value.length > 0;
}

export function isMatch(value: string): boolean {
  return value.length > 0;
}

export function narrows(value: unknown): value is string {
  return typeof value === 'string';
}

export function useProbeHook(): boolean {
  return true;
}

export function boolFlag(value: string, loud: boolean): string {
  return loud ? value.toUpperCase() : value;
}

export function boolOptional(value: string, loud?: boolean): string {
  return loud ? value.toUpperCase() : value;
}

export function boolOptions(value: string, options: { readonly loud: boolean }): string {
  return options.loud ? value.toUpperCase() : value;
}

export function sameNumbers(width: number, height: number): number {
  return width * height;
}

export function sameStrings(left: string, right?: string): string {
  return left + (right ?? '');
}

export function mixedPrimitives(count: number, label: string): string {
  return label.repeat(count);
}

export function coordinatePair(x: number, y: number): number {
  return x + y;
}

export function deltaPair(dx: number, dy: number): number {
  return dx + dy;
}

export function deltaNamedPair(deltaX: number, deltaY: number): number {
  return deltaX + deltaY;
}

export function clientPair(clientX: number, clientY: number): number {
  return clientX + clientY;
}

export function sampleAt(at: number, value: number): number {
  return at + value;
}

export interface BadReexport {
  options: BookOptions;
}

export type { MejiroReaderPreferences };

export interface GoodReexport {
  preferences: MejiroReaderPreferences;
}

export interface MejiroMessages {
  readonly pageNumber: string;
  readonly remainingPages: string;
}

export interface PageFurnitureContext {
  readonly pageNumber: number;
  readonly remainingPageCount: number;
}

export interface SideSlot {
  side: 'right' | 'left';
}

export const UndeclaredSlots = defineComponent({
  setup(_props, { slots }) {
    return () => h('div', slots.header?.({ side: 'right' }));
  },
});

export const InlineSlots = defineComponent({
  slots: Object as SlotsType<{ cell?: (slot: { index: number }) => VNode[] }>,
  setup(_props, { slots }) {
    return () => h('div', slots.cell?.({ index: 0 }));
  },
});

export const NamedSlots = defineComponent({
  slots: Object as SlotsType<{ cell?: (slot: SideSlot) => VNode[] }>,
  setup(_props, { slots }) {
    return () => h('div', slots.cell?.({ side: 'left' }));
  },
});

export const DefaultSlot = defineComponent({
  setup(_props, { slots }) {
    return () => (slots.default ? slots.default() : null);
  },
});
