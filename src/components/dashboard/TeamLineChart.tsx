import { useEffect, useRef, useState } from "react";
import { SPRINT_BOARD_HISTORY } from "@/data/SprintBoard.data";
import {
  Background,
  Border,
  Chart,
  Palette,
  Text,
  CHART_LABEL_FONT_SIZE,
  CHART_LABEL_LINE_HEIGHT_PX,
  CHART_LABEL_MAX_LINES,
  chartLegendStyle,
  chartLabelSvgProps,
  fitVerticalChartLabelFontSize,
  wrapChartLabel,
} from "@/lib/theme";
import { VerticalSprintLabels } from "@/components/dashboard/VerticalSprintLabels";
import { Card } from "@/components/shared/Containers";
import { SectionTitle } from "@/components/shared/Sections";

export type StoryPointsHoursPoint = {
  id?: string;
  label: string;
  sublabel?: string | null;
  storyPointsDone: number;
  hoursSpent: number;
};

type StoryPointsHoursLineChartProps = {
  entries: StoryPointsHoursPoint[];
  glowFilterId?: string;
  showHeaderTotals?: boolean;
  verticalLabels?: boolean;
};

const LABEL_FONT_SIZE = CHART_LABEL_FONT_SIZE;
const LABEL_LINE_HEIGHT = CHART_LABEL_LINE_HEIGHT_PX;
const LABEL_MAX_LINES = CHART_LABEL_MAX_LINES;

function formatChartValue(value: number): string {
  return Number((Math.round(value * 100) / 100).toFixed(2)).toString();
}

function getValueDelta(current: number, previous: number | null): number | null {
  if (previous === null || !Number.isFinite(previous) || !Number.isFinite(current)) {
    return null;
  }

  return Math.round((current - previous) * 100) / 100;
}

function formatDeltaLabel(delta: number | null): string {
  if (delta === null) {
    return "—";
  }

  if (delta === 0) {
    return "0";
  }

  const absolute = formatChartValue(Math.abs(delta));
  return delta > 0 ? `+${absolute}` : `-${absolute}`;
}

function getDeltaColor(delta: number | null): string {
  if (delta === null || delta === 0) {
    return Text.muted;
  }

  return delta > 0 ? Palette.green : "#ff6b6b";
}

function getDeltaArrow(delta: number | null): string {
  if (delta === null || delta === 0) {
    return "";
  }

  return delta > 0 ? " ▲" : " ▼";
}

export function StoryPointsHoursLineChart({
  entries,
  glowFilterId = "teamComparisonGlow",
  showHeaderTotals = true,
  verticalLabels = false,
}: StoryPointsHoursLineChartProps) {
  const [animated, setAnimated] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [visibleSeries, setVisibleSeries] = useState({
    storyPoints: true,
    hours: true,
  });
  const chartFrameRef = useRef<HTMLDivElement | null>(null);
  const [frameWidth, setFrameWidth] = useState(560);

  useEffect(() => {
    setAnimated(false);
    const t = setTimeout(() => setAnimated(true), 120);
    return () => clearTimeout(t);
  }, [entries]);

  useEffect(() => {
    if (!verticalLabels) {
      return;
    }

    const element = chartFrameRef.current;
    if (!element || typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver((observations) => {
      const width = observations[0]?.contentRect.width;
      if (Number.isFinite(width) && width > 0) {
        setFrameWidth(width);
      }
    });

    observer.observe(element);
    setFrameWidth(element.getBoundingClientRect().width || 560);

    return () => observer.disconnect();
  }, [verticalLabels, entries.length]);

  const totalStoryPoints = entries.reduce(
    (sum, sprint) => sum + sprint.storyPointsDone,
    0,
  );
  const totalHours = entries.reduce(
    (sum, sprint) => sum + sprint.hoursSpent,
    0,
  );
  const pointsPerHour = totalHours
    ? (totalStoryPoints / totalHours).toFixed(2)
    : "0.00";

  const W = 560;
  const pL = 42;
  const pR = 46;
  const pT = 26;
  const plotH = 148;
  const cW = W - pL - pR;
  const step = entries.length > 1 ? cW / (entries.length - 1) : 0;
  const labelMaxWidth =
    entries.length > 1 ? Math.max(step * 0.9, 64) : Math.min(cW * 0.5, 160);
  const verticalLabelFit = fitVerticalChartLabelFontSize({
    containerWidthPx: frameWidth,
    viewBoxWidth: W,
    plotWidth: cW,
    entryCount: entries.length,
    columnCount: 2,
  });
  const verticalLabelFontSize = verticalLabelFit.fontSize;
  const verticalChartWidth = Math.max(frameWidth, verticalLabelFit.minContainerWidthPx);
  const wrappedLabels = verticalLabels
    ? entries.map((entry) => [entry.label])
    : entries.map((entry) =>
        wrapChartLabel(
          entry.label,
          labelMaxWidth,
          LABEL_FONT_SIZE,
          entry.sublabel ? Math.max(LABEL_MAX_LINES - 1, 1) : LABEL_MAX_LINES,
        ),
      );
  const maxLabelLines = Math.max(
    1,
    ...wrappedLabels.map((lines, index) =>
      lines.length + (entries[index]?.sublabel ? 1 : 0),
    ),
  );
  const pB = verticalLabels ? 14 : 18 + maxLabelLines * LABEL_LINE_HEIGHT;
  const cH = plotH;
  const H = pT + cH + pB;
  const maxStoryPoints =
    Math.max(0, ...entries.map((s) => s.storyPointsDone), 0) + 5;
  const maxHours = Math.max(0, ...entries.map((s) => s.hoursSpent), 0) + 20;

  const points = entries.map((s, i) => ({
    key: s.id ?? `${s.label}-${i}`,
    x: pL + (entries.length === 1 ? cW / 2 : i * step),
    storyY: pT + cH - (s.storyPointsDone / maxStoryPoints) * cH,
    hoursY: pT + cH - (s.hoursSpent / maxHours) * cH,
    labelLines: wrappedLabels[i] ?? [s.label],
    sublabel: s.sublabel?.trim() || null,
    storyPointsDone: s.storyPointsDone,
    hoursSpent: s.hoursSpent,
  }));

  const pathFor = (key: "storyY" | "hoursY") =>
    points
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p[key].toFixed(1)}`)
      .join(" ");

  const showStoryPoints = visibleSeries.storyPoints;
  const showHours = visibleSeries.hours;
  const toggleSeries = (key: "storyPoints" | "hours") => {
    setVisibleSeries((current) => {
      const visibleCount = Number(current.storyPoints) + Number(current.hours);
      if (current[key] && visibleCount <= 1) return current;
      return { ...current, [key]: !current[key] };
    });
  };
  const storyPath = pathFor("storyY");
  const hoursPath = pathFor("hoursY");
  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const hoveredPoint = hovered !== null ? points[hovered] : null;
  const previousPoint =
    hovered !== null && hovered > 0 ? points[hovered - 1] : null;
  const storyDelta = hoveredPoint
    ? getValueDelta(
        hoveredPoint.storyPointsDone,
        previousPoint?.storyPointsDone ?? null,
      )
    : null;
  const hoursDelta = hoveredPoint
    ? getValueDelta(hoveredPoint.hoursSpent, previousPoint?.hoursSpent ?? null)
    : null;

  const getTooltipPlacement = (point: (typeof points)[number]) => {
    const tipWidthPct = (148 / W) * 100;
    const tipHeightPct = (64 / H) * 100;
    let leftPct = (point.x / W) * 100;
    leftPct = Math.min(
      Math.max(leftPct, tipWidthPct / 2 + 2),
      100 - tipWidthPct / 2 - 2,
    );

    const aboveY = Math.min(point.storyY, point.hoursY);
    const belowY = Math.max(point.storyY, point.hoursY);
    let topPct = ((aboveY - 10) / H) * 100 - tipHeightPct;
    if (topPct < 2) {
      topPct = ((belowY + 12) / H) * 100;
    }
    topPct = Math.min(Math.max(topPct, 2), 100 - tipHeightPct - 8);

    return { leftPct, topPct };
  };

  const tooltipPlacement = hoveredPoint
    ? getTooltipPlacement(hoveredPoint)
    : null;

  return (
    <div>
      {showHeaderTotals ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            marginBottom: 12,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              fontSize: 20,
              fontWeight: 800,
              fontFamily: "'DM Mono',monospace",
              color: Palette.cyan,
              letterSpacing: "-0.03em",
            }}
          >
            {formatChartValue(totalStoryPoints)} SP
          </span>
          <span
            style={{
              fontSize: 20,
              fontWeight: 800,
              fontFamily: "'DM Mono',monospace",
              color: Palette.gold,
              letterSpacing: "-0.03em",
            }}
          >
            {formatChartValue(totalHours)} hrs
          </span>
          <span
            style={{
              fontSize: 11,
              fontFamily: "'DM Mono',monospace",
              color: Text.subtle,
              fontWeight: 700,
            }}
          >
            {pointsPerHour} SP/hr
          </span>
        </div>
      ) : null}

      <div
        style={{
          display: "flex",
          gap: 16,
          marginBottom: 8,
          flexWrap: "wrap" as const,
        }}
      >
        {(
          [
            ["storyPoints", Palette.cyan, "Completed story points"],
            ["hours", Palette.gold, "Hours spent"],
          ] as const
        ).map(([key, seriesColor, seriesLabel]) => {
          const isVisible = visibleSeries[key];
          return (
            <label
              key={key}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                cursor: "pointer",
                userSelect: "none",
                opacity: isVisible ? 1 : 0.45,
              }}
            >
              <input
                type="checkbox"
                checked={isVisible}
                onChange={() => toggleSeries(key)}
                style={{
                  width: 14,
                  height: 14,
                  accentColor: seriesColor,
                  cursor: "pointer",
                }}
              />
              <div
                style={{
                  width: 18,
                  height: 2,
                  background: seriesColor,
                  borderRadius: 99,
                }}
              />
              <span style={{ ...chartLegendStyle, color: Text.muted }}>
                {seriesLabel}
              </span>
            </label>
          );
        })}
      </div>

      <div
        ref={chartFrameRef}
        style={{
          width: "100%",
          maxWidth: "100%",
          minWidth: 0,
          overflowX: verticalLabels ? "auto" : "hidden",
          overflowY: "visible",
        }}
      >
        {entries.length === 0 ? (
          <div
            style={{
              padding: "28px 8px",
              textAlign: "center",
              fontSize: 12,
              color: Text.muted,
              fontFamily: "'DM Sans',sans-serif",
            }}
          >
            No sprint data for the selected period.
          </div>
        ) : (
          <div
            style={{
              width: "100%",
              maxWidth: verticalLabels ? "none" : "100%",
              minWidth: verticalLabels ? verticalChartWidth : 0,
            }}
            onMouseLeave={() => setHovered(null)}
          >
            <div style={{ position: "relative" }}>
            <svg
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="xMidYMid meet"
              style={{
                width: "100%",
                maxWidth: "100%",
                height: "auto",
                display: "block",
                overflow: "hidden",
              }}
            >
            <defs>
              <filter id={glowFilterId}>
                <feGaussianBlur stdDeviation="1.6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {gridTicks.map((tick) => {
              const y = pT + cH - tick * cH;
              return (
                <g key={tick}>
                  <line
                    x1={pL}
                    y1={y}
                    x2={W - pR}
                    y2={y}
                    stroke={Chart.grid}
                    strokeWidth="1"
                    strokeDasharray="4 3"
                  />
                  <text
                    x={pL - 6}
                    y={y + 3}
                    textAnchor="end"
                    fill={Text.faint}
                    {...chartLabelSvgProps}
                  >
                    {Math.round(maxStoryPoints * tick)}
                  </text>
                  <text
                    x={W - pR + 6}
                    y={y + 3}
                    textAnchor="start"
                    fill={Text.faint}
                    {...chartLabelSvgProps}
                  >
                    {Math.round(maxHours * tick)}
                  </text>
                </g>
              );
            })}

            {showStoryPoints ? (
              <text x={pL} y={12} fill={Palette.cyan} {...chartLabelSvgProps}>
                SP
              </text>
            ) : null}
            {showHours ? (
              <text
                x={W - pR}
                y={12}
                textAnchor="end"
                fill={Palette.gold}
                {...chartLabelSvgProps}
              >
                HRS
              </text>
            ) : null}

            {showStoryPoints ? (
            <path
              d={storyPath}
              fill="none"
              stroke={Palette.cyan}
              strokeWidth="1.75"
              strokeLinejoin="round"
              filter={`url(#${glowFilterId})`}
              style={{
                opacity: animated ? 1 : 0,
                transition: "opacity 0.45s ease",
              }}
            />
            ) : null}
            {showHours ? (
            <path
              d={hoursPath}
              fill="none"
              stroke={Palette.gold}
              strokeWidth="1.75"
              strokeLinejoin="round"
              strokeDasharray="5 4"
              filter={`url(#${glowFilterId})`}
              style={{
                opacity: animated ? 1 : 0,
                transition: "opacity 0.45s ease 0.08s",
              }}
            />
            ) : null}

            {points.map((p, i) => (
              <g key={p.key} onMouseEnter={() => setHovered(i)}>
                <line
                  x1={p.x}
                  y1={pT}
                  x2={p.x}
                  y2={pT + cH}
                  stroke={
                    hovered === i ? Border.tooltipSoft : "rgba(100,180,255,0.04)"
                  }
                  strokeWidth="1"
                />
                {showStoryPoints ? (
                  <circle
                    cx={p.x}
                    cy={p.storyY}
                    r={hovered === i ? 5 : 3}
                    fill={Palette.cyan}
                    stroke={Palette.navy}
                    strokeWidth="1.2"
                    style={{ opacity: animated ? 1 : 0, transition: "all 0.2s" }}
                  />
                ) : null}
                {showHours ? (
                  <circle
                    cx={p.x}
                    cy={p.hoursY}
                    r={hovered === i ? 5 : 3}
                    fill={Palette.gold}
                    stroke={Palette.navy}
                    strokeWidth="1.2"
                    style={{ opacity: animated ? 1 : 0, transition: "all 0.2s" }}
                  />
                ) : null}
                {verticalLabels ? null : (
                  <text
                    x={p.x}
                    y={pT + cH + 14}
                    textAnchor="middle"
                    fill={Text.muted}
                    {...chartLabelSvgProps}
                  >
                    {p.labelLines.map((line, lineIndex) => (
                      <tspan
                        key={`${p.key}-line-${lineIndex}`}
                        x={p.x}
                        dy={lineIndex === 0 ? 0 : LABEL_LINE_HEIGHT}
                      >
                        {line}
                      </tspan>
                    ))}
                    {p.sublabel ? (
                      <tspan
                        x={p.x}
                        dy={LABEL_LINE_HEIGHT}
                        fill={Text.faint}
                      >
                        {p.sublabel}
                      </tspan>
                    ) : null}
                  </text>
                )}
              </g>
            ))}

            <line
              x1={pL}
              y1={pT + cH}
              x2={W - pR}
              y2={pT + cH}
              stroke={Chart.axis}
              strokeWidth="1"
            />
            </svg>

            {hoveredPoint && tooltipPlacement ? (
              <div
                style={{
                  position: "absolute",
                  left: `${tooltipPlacement.leftPct}%`,
                  top: `${tooltipPlacement.topPct}%`,
                  transform: "translateX(-50%)",
                  zIndex: 6,
                  pointerEvents: "none",
                  minWidth: 148,
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: Background.tooltipAlt,
                  border: `1px solid ${Border.tooltipSoft}`,
                  boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
                }}
              >
                {showStoryPoints ? (
                  <div
                    style={{
                      fontSize: 11,
                      fontFamily: "'DM Mono',monospace",
                      fontWeight: 800,
                      color: Palette.cyan,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {formatChartValue(hoveredPoint.storyPointsDone)} SP done
                    <span style={{ color: getDeltaColor(storyDelta), marginLeft: 6 }}>
                      {formatDeltaLabel(storyDelta)}
                      {getDeltaArrow(storyDelta)}
                    </span>
                  </div>
                ) : null}
                {showHours ? (
                  <div
                    style={{
                      marginTop: showStoryPoints ? 4 : 0,
                      fontSize: 11,
                      fontFamily: "'DM Mono',monospace",
                      fontWeight: 800,
                      color: Palette.gold,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {formatChartValue(hoveredPoint.hoursSpent)} hrs spent
                    <span style={{ color: getDeltaColor(hoursDelta), marginLeft: 6 }}>
                      {formatDeltaLabel(hoursDelta)}
                      {getDeltaArrow(hoursDelta)}
                    </span>
                  </div>
                ) : null}
                {previousPoint ? null : (
                  <div
                    style={{
                      marginTop: 6,
                      fontSize: 9,
                      color: Text.faint,
                      fontFamily: "'DM Sans',sans-serif",
                    }}
                  >
                    No previous sprint
                  </div>
                )}
              </div>
            ) : null}
            </div>
            {verticalLabels ? (
              <VerticalSprintLabels
                labels={points.map((point) => ({
                  key: point.key,
                  x: point.x,
                  lines: point.sublabel
                    ? [point.labelLines.join(" "), point.sublabel]
                    : point.labelLines,
                }))}
                viewBoxWidth={W}
                fontSize={verticalLabelFontSize}
              />
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

const TeamLineChart = () => {
  const entries: StoryPointsHoursPoint[] = SPRINT_BOARD_HISTORY.map((sprint) => ({
    label: sprint.sprint.replace("Sprint ", "S").replace(" (Current)", ""),
    storyPointsDone: sprint.storyPointsDone,
    hoursSpent: sprint.hoursSpent,
  }));

  return (
    <Card>
      <SectionTitle>Completed Story Points vs Hours Spent</SectionTitle>
      <div style={{ marginTop: -8 }}>
        <StoryPointsHoursLineChart
          entries={entries}
          glowFilterId="teamComparisonGlow"
        />
      </div>
    </Card>
  );
};

export default TeamLineChart;
