import { redirect } from "next/navigation";

// Old link. Cashing out is now "Withdraw to wallet".
export default function CashOutPage() {
  redirect("/withdraw");
}
