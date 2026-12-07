import { defineComponent, type PropType } from 'vue';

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
}

export interface GoodMembers {
  pageWidth: number;
  fullBleed?: boolean;
  itemAt(index: number): number;
  annotationsButton: string;
  selectionSearch: string;
  contextLength: number;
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
