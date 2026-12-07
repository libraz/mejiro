/** True while a keydown belongs to an input method; keyCode 229 covers browsers that end a composition with a keydown whose isComposing is already false. */
export function isImeKey(event: { isComposing: boolean; keyCode: number }): boolean {
  return event.isComposing || event.keyCode === 229;
}
