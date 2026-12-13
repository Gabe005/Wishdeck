import Image from "next/image";
import { priceLabel, rarityFor, RARITY_LABEL, starsFor, type CardData } from "@/lib/cards/card";
import styles from "./mini-card.module.css";

/**
 * How a mini card's art loads. "lazy" (the default) lets the browser decide; "first" asks
 * for it ahead of everything else; "later" holds it back (an empty frame of the same size)
 * until the cards above have theirs, so a grid of 30 doesn't share a slow connection 30 ways.
 */
export type ArtLoading = "lazy" | "first" | "later";

interface MiniCardProps {
  card: CardData;
  art?: ArtLoading;
  /** Called once the art has loaded, or failed to. */
  onArtSettled?: () => void;
}

/** A card shrunk to fit a binder pocket or a picker grid: frame, art, name, stars, price. */
export function MiniCard({ card, art = "lazy", onArtSettled }: MiniCardProps) {
  const rarity = rarityFor(card.popularityRank, card.catalogSize);
  const stars = starsFor(card.reviewPct);
  const price = priceLabel(card);
  return (
    <span className={styles.mini} data-rarity={rarity}>
      <span className={styles.miniFace}>
        {art === "later" ? (
          <span className={styles.miniArt} data-waiting />
        ) : (
          <Image
            className={styles.miniArt}
            src={card.headerImage}
            alt=""
            width={460}
            height={215}
            sizes="180px"
            unoptimized
            loading={art === "first" ? "eager" : "lazy"}
            fetchPriority={art === "first" ? "high" : undefined}
            onLoad={onArtSettled}
            onError={onArtSettled}
          />
        )}
        <span className={styles.miniName}>{card.name}</span>
        <span className={styles.miniStars} role="img" aria-label={`${stars} of 10 stars`}>
          {Array.from({ length: stars }, (_, i) => (
            <svg key={i} viewBox="0 0 24 24" aria-hidden>
              <path d="M12 1.8l3.1 6.6 7.1.9-5.2 4.9 1.3 7.1L12 17.8l-6.3 3.5 1.3-7.1-5.2-4.9 7.1-.9z" />
            </svg>
          ))}
        </span>
        <span className={styles.miniFoot}>
          <span className={styles.miniTier}>{RARITY_LABEL[rarity]}</span>
          {price && (
            <span className={styles.miniPrice}>
              {card.discountPct > 0 && <b>−{card.discountPct}%</b>}
              {price}
            </span>
          )}
        </span>
      </span>
    </span>
  );
}
