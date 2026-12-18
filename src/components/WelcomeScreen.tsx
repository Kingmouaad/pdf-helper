import React from "react";
import type { DocumentReadingState } from "../shared/types";

interface WelcomeScreenProps {
  recentDocuments: DocumentReadingState[];
  errorMessage: string | null;
  onOpenDialog: () => void;
  onOpenRecent: (filePath: string) => void;
  onRemoveRecent: (filePath: string) => void;
}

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
        <h1>PDF Vocabulary Reader</h1>
        <p className="welcome-subtitle">
          Open a technical English PDF to read with selectable text and automatic
          page memory.
        </p>

        {errorMessage && (
          <div className="error-banner" role="alert">
            {errorMessage}
          </div>
        )}

        <div className="welcome-actions">
          <button
            type="button"
            className="btn btn-primary btn-large"
            onClick={onOpenDialog}
          >
            Open PDF File…
          </button>
          <span className="drop-hint">or drag and drop a .pdf file anywhere</span>
        </div>

        {recentDocuments.length > 0 && (
          <section className="recent-section">
            <h2>Recent Books</h2>
            <ul className="recent-list">
              {recentDocuments.map((doc) => (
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
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
};
