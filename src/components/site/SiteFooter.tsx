import styles from "./site-footer.module.css";

/**
 * At the foot of every page, below the playmat: who made what. Valve's terms for the Steam
 * Web API ask that we don't suggest Valve endorses us, and every name, picture, price and
 * review on a card is Steam's.
 */
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <p>
        Wishdeck is a fan project, not affiliated with or endorsed by Valve. Steam and the Steam
        logo are trademarks of Valve Corporation in the U.S. and other countries.
      </p>
      <p>
        Game names, art, prices and reviews:{" "}
        <a href="https://store.steampowered.com/" rel="noopener">
          Steam
        </a>
        . Made by Gabe005 ·{" "}
        <a href="https://github.com/Gabe005/Wishdeck" rel="noopener">
          Source on GitHub
        </a>
      </p>
    </footer>
  );
}
