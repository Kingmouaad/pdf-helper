import React, { useEffect, useState } from "react";
import type { UpdateState } from "../shared/types";
import brand from "../assets/brand.svg";
import { btn } from "./ui";

/** A new version: first its download, then the choice to restart. It sits above the page, never on top of it. */
export const UpdateCard: React.FC = () => {
  const [update, setUpdate] = useState<UpdateState | null>(null);
  // Hiding the download doesn't hide the news that it is ready.
  const [hidden, setHidden] = useState<"none" | "download" | "all">("none");
  const [restarting, setRestarting] = useState(false);

  useEffect(() => window.pdfReaderAPI.onUpdateState(setUpdate), []);

  const ready = update?.ready ?? false;
  const shown = update !== null && hidden !== "all" && (ready || hidden === "none");

  return (
    // The status element is always there: screen readers announce only what changes inside one.
    <div role="status" className="shrink-0 bg-viewer in-data-focus:hidden">
      {shown && (
        <section
          key={String(ready)}
          aria-label="App update"
          className="mx-auto my-2.5 flex w-[min(680px,calc(100%-28px))] animate-pop-in items-center gap-3.5 rounded-2xl border border-line-strong bg-surface bg-[radial-gradient(300px_120px_at_0_0,var(--color-accent-soft),transparent)] px-4 py-3"
        >
          <img src={brand} alt="" className="size-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-serif text-lg text-ink">
              {restarting
                ? "Closing to update…"
                : ready
                  ? `Version ${update.version} is ready`
                  : `Version ${update.version} is on its way`}
            </p>
            <p className="mt-0.5 text-sm leading-[1.45] text-muted">
              {ready
                ? "Restarting can take about a minute. If you choose Later, it installs when you close the app."
                : "It downloads in the background. Keep reading."}
            </p>
            {!ready && (
              <div
                className="mt-2 h-[3px] overflow-hidden rounded-full bg-line"
                role="progressbar"
                aria-label="Download"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={update.percent}
              >
                <div
                  className="h-full origin-left bg-accent [transition:scale_0.3s_ease]"
                  style={{ scale: `${update.percent / 100} 1` }}
                />
              </div>
            )}
          </div>
          {ready && (
            <button
              type="button"
              className={btn("primary", "bar")}
              disabled={restarting}
              onClick={() => {
                setRestarting(true);
                void window.pdfReaderAPI.installUpdate();
              }}
            >
              Restart now
            </button>
          )}
          <button
            type="button"
            className={btn("ghost", "bar")}
            disabled={restarting}
            onClick={() => setHidden(ready ? "all" : "download")}
          >
            {ready ? "Later" : "Hide"}
          </button>
        </section>
      )}
    </div>
  );
};
