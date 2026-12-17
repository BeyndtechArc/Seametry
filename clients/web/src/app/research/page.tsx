import { film } from "./flow.tokens";
import Link from "next/link";
import { PublicShell } from "../public-shell";
import styles from "./research.module.css";

export const metadata = { title: "Research | Seametry", description: "Interactive studies of tokenized equities and basket execution." };

export default function Research() {
  return <PublicShell current="research"><section className={styles.lab}>
    <h1>Research</h1>
    <Link prefetch={false} className={styles.cover} href="/research/basket-capacity">
      <span>01 / 16 Dec 2026</span>
      <strong>Basket capacity</strong>
      <span>How much of a $250,000 basket fits overnight?</span>
      <svg viewBox="0 0 800 150" aria-hidden="true">
        {[50,20,15,10,5].map((weight,i)=>{
          const y=15+i*30, end=15+[30,72,93,108,117][i];
          return <path fill={[film.acid,film.violet,film.teal,film.active,film.indigo][i]} key={weight} d={`M0 ${y-12} C300 ${y-12} 440 ${end-weight*.6} 620 ${end-weight*.6} H800 V${end+weight*.6} H620 C440 ${end+weight*.6} 300 ${y+12} 0 ${y+12}Z`}/>;
        })}
      </svg>
      <span>Explore study</span>
    </Link>
  </section></PublicShell>;
}
