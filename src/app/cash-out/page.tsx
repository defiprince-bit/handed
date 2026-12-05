import Link from "next/link";
import { Shell } from "@/components/ui";

export default function CashOutPage() {
  return (
    <Shell
      right={
        <Link href="/dashboard" className="btn btn-ghost">
          Dashboard
        </Link>
      }
    >
      <div className="card">
        <h1 className="mb-3 text-2xl font-semibold tracking-tight">Cash out</h1>
        <p>Cash out to your local bank, coming later.</p>
        <p className="quiet mt-4">
          This screen is a mock. No transfer is made, and nothing is withdrawn from your balance.
        </p>
      </div>
    </Shell>
  );
}
