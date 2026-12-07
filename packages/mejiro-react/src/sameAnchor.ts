import type { InChapterAnchor } from '@libraz/mejiro';

/** Whether two in-chapter anchors name the same position. */
export function sameAnchor(a: InChapterAnchor | null, b: InChapterAnchor | null): boolean {
  if (!(a && b)) return a === b;
  return a.paragraphIndex === b.paragraphIndex && a.charIndex === b.charIndex;
}
