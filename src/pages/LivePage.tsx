import { useEffect, useRef, useState } from "react";
import { oneConcert } from "../content/choir";
import { fetchFundraisers, formatKes, formatPercent, progressPercent } from "../lib/api";
import { useCountUp } from "../lib/motion";
import type { Fundraiser } from "../types";
import "../live.css";

type Gift = { id: string; name: string; amount: number; at: string };

const POLL_MS = 8000;

function pickFund(funds: Fundraiser[]): Fundraiser | null {
  return (
    funds.find((f) => f.slug === oneConcert.fundraiserSlug) ??
    funds.find((f) => f.kind === "campaign" && f.show_progress) ??
    null
  );
}

function timeAgo(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short" });
}

/**
 * Full-screen fundraiser tally for a projector or TV.
 * /live          first names with each gift
 * /live?names=off amounts only
 */
export function LivePage() {
  const showNames = new URLSearchParams(window.location.search).get("names") !== "off";
  const [fund, setFund] = useState<Fundraiser | null>(null);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [now, setNow] = useState(Date.now());
  const [isFull, setIsFull] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const funds = await fetchFundraisers();
        if (alive) setFund(pickFund(funds));
      } catch {
        /* keep the last figure on screen */
      }
      try {
        const res = await fetch("/api/live-gifts", { cache: "no-store" });
        const data = (await res.json()) as { gifts?: Gift[] };
        if (!alive || !data.gifts) return;
        const list = data.gifts;
        if (seen.current) {
          const added = list.filter((g) => !seen.current!.has(g.id)).map((g) => g.id);
          if (added.length) setFresh(new Set(added));
        }
        seen.current = new Set(list.map((g) => g.id));
        setGifts(list);
      } catch {
        /* keep the last list on screen */
      }
      if (alive) setNow(Date.now());
    };
    void load();
    const id = window.setInterval(load, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const onChange = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const goal = fund?.goal_kes ?? 0;
  const raised = fund?.raised_kes ?? 0;
  const { ref, value: shown } = useCountUp<HTMLElement>(raised, 2200);
  const pct = progressPercent(shown, goal);
  const live = !!fund?.live_counting;

  return (
    <div className="live-screen">
      <header className="live-top">
        <div className="live-brand">
          <img src="/logo-nav.png" alt="" />
          <div>
            <strong>Echoes of Praise</strong>
            <span>{fund?.slide_kicker || "Praise Amplified Fundraiser"}</span>
          </div>
        </div>
        <div className="live-top-right">
          <span className={live ? "live-pill is-on" : "live-pill"}>
            <span className="live-pill-dot" aria-hidden />
            {live ? "Live" : "Updated every few seconds"}
          </span>
          {!isFull && (
            <button
              type="button"
              className="live-full-btn"
              onClick={() => void document.documentElement.requestFullscreen?.()}
            >
              Full screen
            </button>
          )}
        </div>
      </header>

      <main className="live-main">
        <section className="live-total" ref={ref} aria-live="polite">
          <p className="live-label">Raised so far</p>
          <p className="live-amount">{formatKes(Math.round(shown))}</p>
          {goal > 0 && (
            <>
              <div
                className="live-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progressPercent(raised, goal))}
              >
                <div className="live-bar-fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="live-goal">
                <span>
                  <strong>{formatPercent(pct)}%</strong> of {formatKes(goal)}
                </span>
                <span>{formatKes(Math.max(0, goal - raised))} to go</span>
              </div>
            </>
          )}
          <p className="live-tagline">
            {fund?.slide_tagline || "Together, we are building a greater sound."}
          </p>
        </section>

        <aside className="live-feed">
          <h2>Recent gifts</h2>
          {gifts.length === 0 ? (
            <p className="live-feed-empty">
              New gifts will appear here as they come in.
            </p>
          ) : (
            <ul>
              {gifts.map((g) => (
                <li key={g.id} className={fresh.has(g.id) ? "is-new" : undefined}>
                  <span className="live-gift-name">
                    {showNames && g.name ? g.name : "A friend"}
                  </span>
                  <span className="live-gift-amount">{formatKes(g.amount)}</span>
                  <span className="live-gift-time">{timeAgo(g.at, now)}</span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </main>

      <footer className="live-give">
        <span className="live-give-brand">Give via M-Pesa</span>
        <span>
          Paybill <strong>{fund?.paybill || "522533"}</strong>
        </span>
        <span>
          Account <strong>{fund?.account_number || "8148850"}</strong>
        </span>
        <span className="live-give-site">echoesofpraize.com/give</span>
      </footer>
    </div>
  );
}
