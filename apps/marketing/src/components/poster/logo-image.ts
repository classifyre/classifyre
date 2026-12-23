/** The logo as a picture a canvas can print, in one ink. */
export async function picture(
  svg: SVGSVGElement,
  ink = "#0a0a0a",
): Promise<HTMLImageElement> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", "320");
  copy.setAttribute("height", "320");
  copy.style.color = ink;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    new XMLSerializer().serializeToString(copy),
  )}`;
  await image.decode();
  return image;
}

/** The logo inside `holder`, whether it is drawn or a picture. */
export async function logoOf(
  holder: Element,
  ink?: string,
): Promise<HTMLImageElement> {
  const svg = holder.querySelector("svg");
  if (svg) return picture(svg, ink);
  const src = holder.querySelector("img")?.src;
  if (!src) throw new Error("no logo here");
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}
