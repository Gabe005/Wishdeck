import type { ReactNode } from "react";
import styles from "./table-message.module.css";

/**
 * A message laid on the playmat: what went wrong (or what ran out) and what to do next.
 * Used for the error and not-found pages and the deck's own empty and offline states, in
 * the binder's "No cards yet" style, so every dead end looks like part of the same table.
 */
export function TableMessage({
  kicker,
  title,
  children,
  actions,
  role,
  headingLevel = 1,
  className,
}: {
  /** A small line above the title, in the mono face: what kind of message this is. */
  kicker: string;
  title: string;
  children: ReactNode;
  /** Buttons or links, the first one styled as the main action. */
  actions?: ReactNode;
  /** "alert" when it appears in answer to something failing, so it's announced. */
  role?: "alert" | "status";
  /** 1 on a page of its own; 2 inside a page that has its own heading. */
  headingLevel?: 1 | 2;
  /** Extra classes, to place it (the deck puts it where the cards would be). */
  className?: string;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <div className={className ? `${styles.message} ${className}` : styles.message} role={role}>
      <p className={styles.kicker}>{kicker}</p>
      <Heading className={styles.title}>{title}</Heading>
      <div className={styles.text}>{children}</div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}

/** Class names for the actions, for buttons and links alike. */
export const tableAction = {
  primary: styles.primary,
  secondary: styles.secondary,
};
