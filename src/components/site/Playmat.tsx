import styles from "./playmat.module.css";

/**
 * The tournament playmat under every page (ADR 0037): navy felt, a printed double border
 * with corner brackets and ruler ticks, a faint seal in the middle, and on wide screens a
 * few card backs, a die and two counters lying at the edges.
 *
 * Fixed to the viewport, so the page scrolls over the mat like cards over a table. Pure
 * decoration: hidden from assistive tech, never clickable, and nothing in it moves.
 */
export function Playmat() {
  return (
    <div className={styles.mat} aria-hidden>
      <div className={styles.felt} />
      <div className={styles.border} />
      <div className={styles.ticks} />
      <Corner className={styles.cornerTL} />
      <Corner className={styles.cornerTR} />
      <Corner className={styles.cornerBL} />
      <Corner className={styles.cornerBR} />
      <Seal />
      <div className={styles.props}>
        <i className={styles.cardBackA} />
        <i className={styles.cardBackB} />
        <i className={styles.die} />
        <i className={styles.tokenGold} />
        <i className={styles.tokenRed} />
      </div>
    </div>
  );
}

/** A printed corner bracket, drawn for the top-left corner and mirrored for the others. */
function Corner({ className }: { className: string }) {
  return (
    <svg className={`${styles.corner} ${className}`} viewBox="0 0 120 120" fill="none">
      <path d="M4 78V14Q4 4 14 4H78" stroke="currentColor" strokeWidth="2" />
      <path d="M16 54V22Q16 16 22 16H54" stroke="currentColor" strokeWidth="1" />
      <path d="M34 24L44 34L34 44L24 34Z" fill="currentColor" />
      <circle cx="4" cy="84" r="2.5" fill="currentColor" />
      <circle cx="84" cy="4" r="2.5" fill="currentColor" />
      <path d="M44 34H62M34 44V62" stroke="currentColor" strokeWidth="1" strokeDasharray="2 4" />
    </svg>
  );
}

/** The seal in the middle of the mat: a ringed band of ticks, the mat's name, two cards. */
function Seal() {
  return (
    <svg className={styles.seal} viewBox="0 0 400 400" fill="none">
      <defs>
        <path id="playmat-seal-text" d="M200 42a158 158 0 1 1 0 316a158 158 0 1 1 0-316" />
      </defs>
      <circle cx="200" cy="200" r="192" stroke="currentColor" strokeWidth="2" />
      <circle
        cx="200"
        cy="200"
        r="184"
        stroke="currentColor"
        strokeWidth="8"
        strokeDasharray="1.2 18.07"
      />
      <circle cx="200" cy="200" r="176" stroke="currentColor" strokeWidth="1" />
      <text className={styles.sealText} fill="currentColor">
        <textPath href="#playmat-seal-text" textLength="985" lengthAdjust="spacing">
          WISHDECK · DRAW · WANT · COLLECT · WISHDECK · DRAW · WANT · COLLECT ·
        </textPath>
      </text>
      <circle cx="200" cy="200" r="140" stroke="currentColor" strokeWidth="1.5" />
      <g transform="rotate(-12 200 200)">
        <rect
          x="152"
          y="134"
          width="96"
          height="134"
          rx="8"
          stroke="currentColor"
          strokeWidth="2"
        />
      </g>
      <g transform="rotate(8 200 200)">
        <rect
          x="152"
          y="134"
          width="96"
          height="134"
          rx="8"
          stroke="currentColor"
          strokeWidth="2"
        />
        <rect
          x="160"
          y="142"
          width="80"
          height="118"
          rx="4"
          stroke="currentColor"
          strokeWidth="1"
        />
        <path
          d="M200 168L207 194L233 201L207 208L200 234L193 208L167 201L193 194Z"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}
