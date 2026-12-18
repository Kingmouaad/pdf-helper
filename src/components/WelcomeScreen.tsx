import React from "react";
import type { DocumentReadingState } from "../shared/types";
import { Icon } from "./Icon";

interface WelcomeScreenProps {
  recentDocuments: DocumentReadingState[];
  errorMessage: string | null;
  onOpenDialog: () => void;
  onOpenRecent: (filePath: string) => void;
  onRemoveRecent: (filePath: string) => void;
}

const FEATURES = [
  "Instant dictionary lookups",
  "AI explanations in context",
  "Offline pronunciation",
  "Export to PDF & CSV",
];

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function readingProgress(doc: DocumentReadingState): number {
  return doc.totalPages ? Math.min(1, doc.lastPage / doc.totalPages) : 0;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  recentDocuments,
  errorMessage,
  onOpenDialog,
  onOpenRecent,
  onRemoveRecent,
}) => {
  return (
    <main className="welcome-screen">
      <div className="welcome-card">
        <div className="welcome-logo" aria-hidden="true">
          <Icon name="book" size={26} />
        </div>
        <h1>PDF Vocabulary Reader</h1>
        <p className="welcome-subtitle">
          Read technical English books and turn every unfamiliar word into
          vocabulary you keep. Select a word to see its meaning, pronunciation
          and translation.
        </p>

        <ul className="feature-chips">
          {FEATURES.map((feature) => (
            <li key={feature} className="pill pill-accent">
              {feature}
            </li>
          ))}
        </ul>

        {errorMessage && (
          <div className="error-banner" role="alert">
            {errorMessage}
          </div>
        )}

        <button type="button" className="dropzone" onClick={onOpenDialog}>
          <Icon name="upload" size={24} />
          <strong>Open a PDF</strong>
          <span>
            or drag &amp; drop it anywhere in the window ·{" "}
            <kbd>Ctrl</kbd> + <kbd>O</kbd>
          </span>
        </button>

        {recentDocuments.length > 0 && (
          <section className="recent-section">
            <h2>Continue reading</h2>
            <ul className="recent-list">
              {recentDocuments.map((doc) => {
                const progress = readingProgress(doc);
                return (
                  <li key={doc.filePath} className="recent-item">
                    <button
                      type="button"
                      className="recent-open-btn"
                      onClick={() => onOpenRecent(doc.filePath)}
                    >
                      <div className="recent-name">{doc.fileName}</div>
                      <div className="recent-meta">
                        <span>
                          Page {doc.lastPage}
                          {doc.totalPages ? ` of ${doc.totalPages}` : ""}
                        </span>
                        <span>·</span>
                        <span>{formatRelativeDate(doc.lastOpenedAt)}</span>
                      </div>
                      {doc.totalPages ? (
                        <div
                          className="recent-progress"
                          role="progressbar"
                          aria-label={`${Math.round(progress * 100)}% read`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(progress * 100)}
                        >
                          <span style={{ width: `${progress * 100}%` }} />
                        </div>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon recent-remove-btn"
                      onClick={() => onRemoveRecent(doc.filePath)}
                      title="Remove from recent list"
                      aria-label={`Remove ${doc.fileName}`}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
};
