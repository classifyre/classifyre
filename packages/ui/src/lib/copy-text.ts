/**
 * Copy text to the clipboard. `navigator.clipboard` exists only in a secure
 * context (https or localhost), so on plain http this falls back to selecting
 * an off-screen textarea. Resolves to whether the text was copied.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const focused = document.activeElement;
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    // An open dialog keeps focus inside itself, so the textarea goes in there.
    const host = focused?.closest('[role="dialog"], [role="alertdialog"]') ?? document.body;
    host.appendChild(area);
    try {
      area.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area.remove();
      if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    }
  }
}
