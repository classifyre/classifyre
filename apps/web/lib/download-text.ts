/** Saves text the page already has as a file. */
export function downloadText(
  fileName: string,
  text: string,
  type = "application/yaml",
): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
