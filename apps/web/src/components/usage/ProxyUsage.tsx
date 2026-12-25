import type { UsageProviderKind } from "@t3tools/contracts/usage";
import { T, useGT, useLocale } from "gt-react";
import { useEffect, useState, type PointerEvent } from "react";

import { useStableCallback } from "../../hooks/useStableCallback";
import { cn } from "../../lib/utils";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Skeleton } from "../ui/skeleton";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { PROVIDER_PRESENTATION } from "./usageProviders";

/** The quota-summary service's `/details` address. Builds without it have no Proxy tab. */
export const PROXY_USAGE_URL: string | undefined = import.meta.env.VITE_PROXY_USAGE_URL;

const POLL_MS = 5 * 60_000;
const PROVIDERS = ["claude", "codex"] as const;

/** Times are epoch seconds; percentages are what is left. */
type Point = readonly [at: number, left: number];

interface ProxyAccount {
  readonly id: string;
  readonly provider: (typeof PROVIDERS)[number];
  readonly name: string;
  readonly plan: string | null;
  readonly fetched: number | null;
  readonly error: string | null;
  readonly windows: readonly {
    readonly label: string;
    readonly left: number | null;
    readonly reset: number | null;
  }[];
  readonly succeeded: number;
  readonly failed: number;
  /** Requests per ten minutes, oldest first. */
  readonly recent: readonly number[];
  readonly cooldowns: number;
}

interface ProxyPool {
  readonly key: string;
  readonly label: string;
  readonly left: number;
  readonly burnPerHour: number;
  readonly runsOut: number | null;
  readonly history: readonly Point[];
  readonly projected: readonly Point[];
}

interface ProxyDetails {
  readonly accounts: readonly ProxyAccount[];
  readonly claudePools: readonly ProxyPool[];
}

interface ProxyUsageState {
  readonly details: ProxyDetails | null;
  readonly loadedAt: number;
  readonly failed: boolean;
}

/** Reads the proxy only while `active`; the service itself caches for about five minutes. */
export function useProxyUsage(active: boolean) {
  const [state, setState] = useState<ProxyUsageState>({
    details: null,
    loadedAt: 0,
    failed: false,
  });
  const load = useStableCallback(async (fresh: boolean) => {
    if (!PROXY_USAGE_URL) return;
    try {
      const response = await fetch(`${PROXY_USAGE_URL}${fresh ? "?fresh" : ""}`, {
        signal: AbortSignal.timeout(45_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const details = (await response.json()) as ProxyDetails;
      setState({ details, loadedAt: Date.now() / 1000, failed: false });
    } catch (error) {
      console.error("Could not read proxy usage.", error);
      setState((previous) => ({ ...previous, failed: true }));
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls the proxy's HTTP service while its tab is open
  useEffect(() => {
    if (!active) return;
    void load(false);
    const timer = setInterval(() => void load(false), POLL_MS);
    return () => clearInterval(timer);
  }, [active, load]);
  return { ...state, refresh: () => load(true) };
}

function countdown(reset: number | null, now: number): string {
  if (reset === null) return "";
  const minutes = Math.max(0, Math.ceil((reset - now) / 60));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
}

function formatTime(at: number, locale: string): string {
  return new Date(at * 1000).toLocaleString(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function ProxyUsageSection({
  details,
  loadedAt,
  failed,
  hiddenProviders,
}: ProxyUsageState & { readonly hiddenProviders: ReadonlySet<UsageProviderKind> }) {
  if (details === null) {
    return failed ? (
      <p role="alert" className="text-sm text-destructive">
        <T>Could not reach the proxy. Check that Tailscale is connected, then refresh.</T>
      </p>
    ) : (
      <Skeleton className="h-64 w-full" />
    );
  }
  return (
    <div className="flex flex-col gap-8">
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          <T>Could not reach the proxy. These are the last numbers it sent.</T>
        </p>
      ) : null}
      {hiddenProviders.has("claude") || details.claudePools.length === 0 ? null : (
        <PoolForecast pools={details.claudePools} now={loadedAt} />
      )}
      {PROVIDERS.filter((provider) => !hiddenProviders.has(provider)).map((provider) => (
        <ProviderAccounts
          key={provider}
          provider={provider}
          accounts={details.accounts.filter((account) => account.provider === provider)}
          now={loadedAt}
        />
      ))}
    </div>
  );
}

function PoolForecast({ pools, now }: { readonly pools: readonly ProxyPool[]; now: number }) {
  const gt = useGT();
  const locale = useLocale();
  const [selectedKey, setSelectedKey] = useState("seven_day");
  const pool = pools.find((candidate) => candidate.key === selectedKey) ?? pools[0];
  if (pool === undefined) return null;
  return (
    <section className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col items-start gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-4xl font-semibold text-foreground tabular-nums">{pool.left}%</p>
          <p className="text-xs text-muted-foreground">
            <T>Average left across Claude accounts</T>
          </p>
        </div>
        <ToggleGroup
          aria-label={gt`Claude limit`}
          variant="segmented"
          value={[pool.key]}
          onValueChange={(next) => {
            if (next[0]) setSelectedKey(next[0]);
          }}
        >
          {pools.map((option) => (
            <Toggle key={option.key} value={option.key}>
              {option.label}
            </Toggle>
          ))}
        </ToggleGroup>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-xs">
          <dt className="text-muted-foreground">
            <T>Burn, past 24h</T>
          </dt>
          <dd className="text-foreground tabular-nums">
            {gt`${{ rate: pool.burnPerHour }}% per hour`}
          </dd>
          <dt className="text-muted-foreground">
            <T>Runs out</T>
          </dt>
          <dd className={cn("tabular-nums", pool.runsOut ? "text-destructive" : "text-foreground")}>
            {pool.runsOut
              ? `${formatTime(pool.runsOut, locale)} (${countdown(pool.runsOut, now)})`
              : gt`Not in the next 7 days`}
          </dd>
        </dl>
      </div>
      <PoolChart pool={pool} />
    </section>
  );
}

function PoolChart({ pool }: { readonly pool: ProxyPool }) {
  const gt = useGT();
  const locale = useLocale();
  const [hovered, setHovered] = useState<Point | null>(null);
  const { history, projected } = pool;
  const points = [...history, ...projected.slice(1)];
  const start = points[0]?.[0] ?? 0;
  const now = projected[0]?.[0] ?? start;
  const span = Math.max(1, (points.at(-1)?.[0] ?? start) - start);
  const x = (at: number) => ((at - start) / span) * 100;
  const path = (line: readonly Point[]) =>
    line.map(([at, left], index) => `${index ? "L" : "M"}${x(at)},${100 - left}`).join("");
  const color = PROVIDER_PRESENTATION.claude.color;

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = start + ((event.clientX - box.left) / box.width) * span;
    let nearest: Point | null = null;
    for (const point of points) {
      if (nearest === null || Math.abs(point[0] - at) < Math.abs(nearest[0] - at)) nearest = point;
    }
    setHovered(nearest);
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium text-foreground">
          <T>Claude quota left</T>
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {hovered === null
            ? gt`Dashed line is the forecast`
            : `${formatTime(hovered[0], locale)} · ${Math.round(hovered[1])}%${hovered[0] > now ? ` · ${gt`forecast`}` : ""}`}
        </span>
      </div>
      <div className="flex gap-2">
        <div
          aria-hidden
          className="flex h-48 w-9 shrink-0 flex-col justify-between text-end text-2xs leading-none text-muted-foreground tabular-nums"
        >
          <span>100%</span>
          <span>50%</span>
          <span>0%</span>
        </div>
        <div
          className="relative h-48 min-w-0 flex-1"
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHovered(null)}
        >
          <svg
            role="img"
            aria-label={gt`Claude quota left over the past week, with a 7 day forecast`}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="size-full overflow-visible"
          >
            {[0, 50, 100].map((y) => (
              <line
                key={y}
                x1={0}
                x2={100}
                y1={y}
                y2={y}
                stroke="var(--border)"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path
              d={`${path(history)}L${x(now)},100L0,100Z`}
              fill={color}
              fillOpacity={0.12}
              stroke="none"
            />
            <path
              d={path(history)}
              fill="none"
              stroke={color}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={path(projected)}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
            {[now, ...(hovered ? [hovered[0]] : [])].map((at, index) => (
              <line
                key={index === 0 ? "now" : "hovered"}
                x1={x(at)}
                x2={x(at)}
                y1={0}
                y2={100}
                stroke="var(--muted-foreground)"
                strokeOpacity={index === 0 ? 0.4 : 1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        </div>
      </div>
      <div className="relative ms-11 h-3 text-2xs leading-none text-muted-foreground">
        <span>{new Date(start * 1000).toLocaleDateString(locale, DAY)}</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${x(now)}%` }}>
          <T>Now</T>
        </span>
        <span className="absolute end-0">
          {new Date((start + span) * 1000).toLocaleDateString(locale, DAY)}
        </span>
      </div>
    </div>
  );
}

const DAY = { month: "short", day: "numeric" } as const;

function ProviderAccounts({
  provider,
  accounts,
  now,
}: {
  readonly provider: ProxyAccount["provider"];
  readonly accounts: readonly ProxyAccount[];
  readonly now: number;
}) {
  const gt = useGT();
  const locale = useLocale();
  const { color, driverKind, label } = PROVIDER_PRESENTATION[provider];
  const columns = [...new Set(accounts.flatMap((a) => a.windows.map((window) => window.label)))];
  const oldest = Math.min(...accounts.flatMap((account) => account.fetched ?? []));
  if (accounts.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <ProviderInstanceIcon driverKind={driverKind} displayName={label} iconClassName="size-4" />
        <h2 className="text-sm font-medium text-foreground">{label}</h2>
        {Number.isFinite(oldest) ? (
          <span className="ms-auto text-xs text-muted-foreground tabular-nums">
            {gt`Read ${{ age: countdown(now, oldest) }} ago`}
          </span>
        ) : null}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-3xl table-fixed text-xs tabular-nums">
          <thead className="text-start text-muted-foreground">
            <tr className="border-b [&>th]:py-2 [&>th]:pe-4 [&>th]:text-start [&>th]:font-normal">
              <th className="w-40">
                <T>Account</T>
              </th>
              {columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
              <th className="w-28">
                <T>Past 3 hours</T>
              </th>
              <th className="w-32">
                <T>Requests</T>
              </th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.id} className="border-b last:border-b-0 [&>td]:py-2.5 [&>td]:pe-4">
                <td>
                  <div className="truncate text-sm text-foreground">{account.name}</div>
                  <div className="truncate text-muted-foreground">
                    {account.plan}
                    {account.cooldowns > 0 ? (
                      <span className="text-warning-foreground">
                        {account.plan ? " · " : ""}
                        <T>Cooling down</T>
                      </span>
                    ) : null}
                  </div>
                </td>
                {account.error !== null ? (
                  <td colSpan={columns.length} className="text-destructive">
                    {account.error}
                  </td>
                ) : (
                  columns.map((column) => {
                    const window = account.windows.find((entry) => entry.label === column);
                    return (
                      <td key={column}>
                        {window === undefined || window.left === null ? (
                          "–"
                        ) : (
                          <LimitCell
                            left={window.left}
                            reset={window.reset}
                            now={now}
                            color={color}
                          />
                        )}
                      </td>
                    );
                  })
                )}
                <td>
                  <RecentRequests counts={account.recent} color={color} />
                </td>
                <td className="text-foreground">
                  {account.succeeded.toLocaleString(locale)}
                  {account.failed > 0 ? (
                    <span className="text-muted-foreground">
                      {" "}
                      {gt`(${{ failed: account.failed }} failed)`}
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function LimitCell({
  left,
  reset,
  now,
  color,
}: {
  readonly left: number;
  readonly reset: number | null;
  readonly now: number;
  readonly color: string;
}) {
  const gt = useGT();
  const locale = useLocale();
  // The taskbar strip warns below the same 30%.
  const low = left < 10 ? "var(--destructive)" : left < 30 ? "var(--warning)" : null;
  return (
    <SharedTooltipTrigger
      render={<div />}
      label={
        reset === null ? gt`No reset pending` : gt`Resets ${{ time: formatTime(reset, locale) }}`
      }
    >
      <div className="flex justify-between gap-2">
        <span className="font-medium text-foreground" style={low ? { color: low } : undefined}>
          {left}%
        </span>
        <span className="text-muted-foreground">{countdown(reset, now)}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full"
          style={{ width: `${left}%`, backgroundColor: low ?? color }}
        />
      </div>
    </SharedTooltipTrigger>
  );
}

function RecentRequests({
  counts,
  color,
}: {
  readonly counts: readonly number[];
  readonly color: string;
}) {
  const gt = useGT();
  const peak = Math.max(1, ...counts);
  const total = counts.reduce((sum, count) => sum + count, 0);
  return (
    <svg
      role="img"
      aria-label={gt`${{ total }} recent requests`}
      viewBox={`0 0 ${Math.max(1, counts.length)} 10`}
      preserveAspectRatio="none"
      className="h-6 w-full"
    >
      <title>{gt`${{ total }} recent requests`}</title>
      <path
        d={counts
          .map(
            (count, index) =>
              `M${index + 0.1},10V${10 - Math.max(0.4, (count / peak) * 10)}h0.8V10Z`,
          )
          .join("")}
        fill={color}
      />
    </svg>
  );
}
