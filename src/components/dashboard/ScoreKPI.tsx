import { useState, useEffect, useLayoutEffect, useRef } from "react";
import Card from "@/components/shared/Containers/Card";
import { Palette, Semantic, Text } from "@/lib/theme";

function ContributionDial({
  percent,
  caption,
  color,
}: {
  percent: number | null;
  caption?: string;
  color: string;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShow(true), 200);
    return () => clearTimeout(timer);
  }, []);
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const safe = percent === null ? 0 : Math.min(100, Math.max(0, percent));
  const offset = circumference - (safe / 100) * circumference;
  const label = percent === null ? "—" : `${percent.toFixed(2)}%`;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      <svg width="96" height="96" viewBox="0 0 96 96" aria-label={`Contribution ${label}`} role="img">
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="rgba(160,210,255,0.16)"
          strokeWidth="8"
        />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={show ? offset : circumference}
          style={{
            transform: "rotate(-90deg)",
            transformOrigin: "48px 48px",
            transition: "stroke-dashoffset 0.8s ease",
          }}
        />
        <text
          x="48"
          y="48"
          textAnchor="middle"
          dominantBaseline="middle"
          fill={color}
          fontFamily="'DM Mono',monospace"
          fontSize="12"
          fontWeight="800"
        >
          {label}
        </text>
      </svg>
      {caption ? (
        <span
          style={{
            fontSize: 11,
            color: Text.subtle,
            fontFamily: "'DM Sans',sans-serif",
          }}
        >
          {caption}
        </span>
      ) : null}
    </div>
  );
}

function PeriodScore({
  value,
  grade,
  label,
  color,
  maxSize,
}: {
  value: string;
  grade?: string;
  label: string;
  color?: string;
  maxSize: number;
}) {
  const columnRef = useRef<HTMLSpanElement>(null);
  const valueRef = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(maxSize);

  useLayoutEffect(() => {
    const column = columnRef.current;
    const valueNode = valueRef.current;
    if (!column || !valueNode) return;

    const fit = () => {
      const available = column.clientWidth;
      if (available <= 0) return;

      let next = maxSize;
      valueNode.style.fontSize = `${next}px`;
      while (next > 11 && valueNode.scrollWidth > available) {
        next -= 1;
        valueNode.style.fontSize = `${next}px`;
      }
      setSize(next);
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(column);
    return () => observer.disconnect();
  }, [maxSize, value]);

  return (
    <span
      ref={columnRef}
      style={{
        display: "flex",
        flex: "1 1 0",
        flexDirection: "column",
        alignItems: "center",
        minWidth: 0,
        maxWidth: "100%",
        overflow: "hidden",
        textAlign: "center",
        gap: 6,
      }}
    >
      <span
        ref={valueRef}
        style={{
          maxWidth: "100%",
          fontSize: size,
          color,
          lineHeight: 1,
          whiteSpace: "nowrap",
        }}
      >
        {value}
      </span>
      {grade ? (
        <span
          style={{
            maxWidth: "100%",
            fontSize: size,
            fontWeight: 700,
            fontFamily: "'DM Sans',sans-serif",
            color,
            letterSpacing: 0,
            lineHeight: 1,
            whiteSpace: "nowrap",
          }}
        >
          {grade}
        </span>
      ) : null}
      <span
        style={{
          maxWidth: "100%",
          overflow: "hidden",
          fontSize: 12,
          fontWeight: 500,
          fontFamily: "'DM Sans',sans-serif",
          color: Text.subtle,
          letterSpacing: 0,
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </span>
    </span>
  );
}

const ScoreKPI = ({
  label,
  value,
  sub,
  color,
  delta,
  deltaLabel,
  deltaSuffix = "%",
  deltaLowerIsBetter = false,
  centered = false,
  dial,
  rankMonths,
  periods,
}: {
  label: string;
  value: string | number;
  sub?: string;
  color: string;
  delta?: number;
  deltaLabel?: string;
  deltaSuffix?: string;
  deltaLowerIsBetter?: boolean;
  centered?: boolean;
  dial?: { percent: number | null; caption?: string } | null;
  periods?: {
    label: string;
    value: string;
    grade?: string;
    emphasized?: boolean;
    color?: string;
    valueSize?: number;
  }[] | null;
  rankMonths?: {
    previousLabel: string;
    previousRank: number | null;
    currentLabel: string;
    currentRank: number | null;
  } | null;
}) => {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 200);
    return () => clearTimeout(t);
  }, []);
  const deltaIncreased = (delta ?? 0) > 0;
  const deltaImproved = deltaLowerIsBetter ? (delta ?? 0) < 0 : (delta ?? 0) >= 0;
  const monthChange =
    rankMonths?.previousRank != null && rankMonths.currentRank != null
      ? rankMonths.previousRank - rankMonths.currentRank
      : null;
  const monthChangeUp = (monthChange ?? 0) > 0;
  const centerContent =
    centered || label === "Rank" || Boolean(periods?.length) || Boolean(dial);
  const crownColor =
    label === "Rank"
      ? ({ 1: Palette.gold, 2: "#c5ced6", 3: "#cd7f32" } as const)[Number(value)]
      : undefined;
  return (
    <Card
      style={{
        flex: 1,
        minWidth: 140,
        display: "flex",
        flexDirection: "column",
        alignItems: centerContent ? "center" : "stretch",
        textAlign: centerContent ? "center" : "left",
        gap: 8,
      }}
    >
      <div
        style={{
          fontSize: 11,
          color: Text.muted,
          fontFamily: "'DM Sans',sans-serif",
          fontWeight: 600,
          textAlign: centerContent ? "center" : "left",
        }}
      >
        {label}
      </div>
      {dial ? (
        <ContributionDial percent={dial.percent} caption={dial.caption} color={color} />
      ) : null}
      {!dial && (
      <div
        style={{
          position: "relative",
          alignSelf: periods?.length
            ? "stretch"
            : centerContent
              ? "center"
              : "flex-start",
          width: periods?.length ? "100%" : undefined,
          minWidth: 0,
          fontSize: label === "Rank" ? 44 : periods?.length ? 22 : 28,
          fontWeight: 800,
          fontFamily: "'DM Mono',monospace",
          color,
          transition: "all 0.6s ease",
          transform: show ? "scale(1)" : "scale(0.8)",
          opacity: show ? 1 : 0,
          letterSpacing: "-0.03em",
          lineHeight: 1,
        }}
      >
        {periods?.length ? (
          <span
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              width: "100%",
              minWidth: 0,
              gap: "clamp(6px, 2%, 14px)",
            }}
          >
            {periods.map((period, index) => (
              <PeriodScore
                key={`${period.label}-${index}`}
                value={period.value}
                grade={period.grade}
                label={period.label}
                color={period.color}
                maxSize={period.valueSize ?? (period.emphasized ? 34 : 18)}
              />
            ))}
          </span>
        ) : (
          value
        )}
        {crownColor && (
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              top: -8,
              right: -14,
              display: "inline-flex",
              transform: "rotate(14deg)",
              transformOrigin: "center",
              lineHeight: 0,
              pointerEvents: "none",
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24">
              <path
                fill={crownColor}
                d="M5 16 3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z"
              />
            </svg>
          </span>
        )}
      </div>
      )}
      {rankMonths && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexWrap: "nowrap",
            gap: 8,
            fontSize: 12,
            lineHeight: 1.2,
            fontFamily: "'DM Sans',sans-serif",
            color: Palette.green,
          }}
        >
          <span>
            <span style={{ fontWeight: 700 }}>{rankMonths.currentLabel}</span>
            {": Rank "}
            {rankMonths.currentRank ?? "—"}
          </span>
          {monthChange !== null && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                fontWeight: 700,
                fontFamily: "'DM Mono',monospace",
                color:
                  monthChange === 0
                    ? Text.muted
                    : monthChangeUp
                      ? Semantic.positive
                      : Semantic.negativeSoft,
              }}
            >
              {monthChange === 0 ? (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  aria-label="No change"
                >
                  <path
                    d="M1.5 6h9"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 2,
                  }}
                >
                  <span>{monthChangeUp ? "\u25b2" : "\u25bc"}</span>
                  <span>
                    {monthChangeUp ? "+" : "-"}
                    {Math.abs(monthChange)}
                  </span>
                </span>
              )}
            </span>
          )}
        </div>
      )}
      {sub && (
        <div
          style={{
            fontSize: 11,
            color: Text.subtle,
            fontFamily: "'DM Sans',sans-serif",
            textAlign: label === "Rank" ? "center" : "left",
          }}
        >
          {sub}
        </div>
      )}
      {delta !== undefined && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: centerContent ? "center" : "flex-start",
            gap: 5,
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              fontFamily: "'DM Mono',monospace",
              color:
                delta === 0
                  ? Text.muted
                  : deltaImproved
                    ? Semantic.positive
                    : Semantic.negativeSoft,
            }}
          >
            {delta === 0 ? (
              <svg width="12" height="12" viewBox="0 0 12 12" aria-label="No change">
                <path
                  d="M1.5 6h9"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              `${deltaIncreased ? "\u25b2" : "\u25bc"} ${Math.abs(delta)}${deltaSuffix}`
            )}
          </span>
          <span
            style={{
              fontSize: 10,
              color: Text.dim,
              fontFamily: "'DM Sans',sans-serif",
            }}
          >
            {deltaLabel || "vs last month"}
          </span>
        </div>
      )}
    </Card>
  );
};

export default ScoreKPI;
