import { SEQ, sid } from "@/lib/schedule";
import type { Screening } from "@/lib/types";

const ORD = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth"];

/**
 * IFFK's screening-sequence marker: one dot per showing of the film, the filled one is this showing.
 * ●○○ = first of three, ○●○ = second of three, ● = the only showing.
 */
export function SeqDots({ s, label }: { s: Screening; label?: boolean }) {
  const q = SEQ[sid(s)];
  if (!q) return null;
  const [i, n] = q;
  const text = n === 1 ? "Only showing" : `${ORD[i] ?? `#${i}`} of ${n} showings`;
  return (
    <span className="seqdots" role="img" aria-label={text} title={text}>
      {Array.from({ length: n }, (_, k) => <i key={k} className={k + 1 === i ? "on" : undefined} />)}
      {label && <small>{n === 1 ? "only showing" : i === n ? "last showing" : `${i} of ${n}`}</small>}
    </span>
  );
}
