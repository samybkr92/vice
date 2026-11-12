/** One header pattern for every workspace page: eyebrow, title, one-line description, actions on the right. */
export function PageHeader({ eyebrow, title, description, actions, children }: { eyebrow?: React.ReactNode; title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="ph">
      <div className="ph-row">
        <div className="ph-text">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
          {description && <p className="ph-desc">{description}</p>}
        </div>
        {actions && <div className="ph-actions">{actions}</div>}
      </div>
      {children}
    </header>
  );
}
