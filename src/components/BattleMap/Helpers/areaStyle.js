// How the Area tool draws: "area" (default) a translucent fill with a dashed outline in the
// same colour, the line keeping its width whatever the zoom or scale; "solid" the colour
// filled in with a black outline, as the old Rectangle and Circle tools drew.
// Saved with the shape like any fabric style (fill, stroke, strokeDashArray...).

export const AREA_DASH = [12, 8];

// "rgba(r,g,b,a)", "rgb(r,g,b)" or "#rrggbb" with the alpha given; anything else unchanged.
export function withAlpha(color, alpha) {
  if (typeof color !== "string") return color;
  const rgb = color.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgb) return `rgba(${rgb[1]},${rgb[2]},${rgb[3]},${alpha})`;
  const hex = color.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (hex) return `rgba(${parseInt(hex[1], 16)},${parseInt(hex[2], 16)},${parseInt(hex[3], 16)},${alpha})`;
  return color;
}

export function areaStyle({ color, opacity = 0.25, style = "area", strokeWidth = 3 }) {
  if (style === "solid") {
    return { fill: withAlpha(color, 1), stroke: "rgba(0,0,0,1)", strokeWidth, strokeDashArray: null, strokeUniform: true };
  }
  return {
    fill: withAlpha(color, Math.min(1, Math.max(0, opacity))),
    stroke: withAlpha(color, 1),
    strokeWidth,
    strokeDashArray: AREA_DASH,
    strokeUniform: true,
  };
}
