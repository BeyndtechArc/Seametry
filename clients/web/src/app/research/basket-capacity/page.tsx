import { PublicShell } from "../../public-shell";
import { Capacity } from "../capacity";

export const metadata = {
  title: "Basket capacity | Seametry Research",
  description: "Change the weights and see which holding limits a tokenized equity basket across four trading sessions.",
};
export default function BasketCapacity(){
  return <PublicShell current="research"><Capacity /></PublicShell>;
}
