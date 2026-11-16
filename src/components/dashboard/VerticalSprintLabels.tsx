import { useLayoutEffect, useRef, useState } from "react";
import { Text } from "@/lib/theme";

type VerticalSprintLabel = {
  key: string;
  x: number;
  lines: string[];
};

type VerticalSprintLabelsProps = {
  labels: VerticalSprintLabel[];
  viewBoxWidth: number;
  fontSize: number;
};

export function VerticalSprintLabels({
  labels,
  viewBoxWidth,
  fontSize,
}: VerticalSprintLabelsProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const estimatedHeight = Math.max(
    36,
    ...labels.map((label) => {
      const longestLine = Math.max(
        1,
        ...label.lines.map((line) => line.trim().length),
      );
      return Math.ceil(longestLine * fontSize * 0.72);
    }),
  );
  const [trackHeight, setTrackHeight] = useState(estimatedHeight);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) {
      return;
    }

    let cancelled = false;
    const measure = () => {
      if (!track || cancelled) {
        return;
      }

      let longest = 0;
      track.querySelectorAll("[data-vertical-sprint-label]").forEach((node) => {
        if (node instanceof HTMLElement) {
          longest = Math.max(longest, node.offsetWidth);
        }
      });

      if (longest <= 1) {
        return;
      }

      const next = Math.ceil(longest + 4);
      setTrackHeight((current) => (Math.abs(current - next) <= 1 ? current : next));
    };

    measure();
    void document.fonts?.ready.then(() => measure());

    return () => {
      cancelled = true;
    };
  }, [labels, fontSize, estimatedHeight]);

  return (
    <div
      ref={trackRef}
      style={{
        position: "relative",
        width: "100%",
        height: trackHeight,
        marginTop: 10,
        overflow: "hidden",
      }}
    >
      {labels.map((label) => {
        const lines = label.lines.map((line) => line.trim()).filter(Boolean);
        const stackHeight = Math.max(lines.length, 1) * fontSize * 1.2;

        return (
          <span
            key={label.key}
            style={{
              position: "absolute",
              left: `calc(${(label.x / viewBoxWidth) * 100}% - ${stackHeight / 2}px)`,
              top: 0,
              width: 0,
              height: 0,
            }}
          >
            <span
              data-vertical-sprint-label=""
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                gap: 1,
                transformOrigin: "right top",
                transform: "rotate(-90deg)",
                fontSize: `${fontSize}px`,
                fontFamily: "'DM Mono', monospace",
                fontWeight: 700,
                letterSpacing: "0.02em",
                textTransform: "uppercase",
                lineHeight: 1.2,
                color: Text.muted,
              }}
            >
              {lines.map((line, index) => (
                <span key={`${label.key}-${index}`} style={{ whiteSpace: "nowrap" }}>
                  {line}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </div>
  );
}
