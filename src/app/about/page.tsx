import Link from "next/link";
import { AppShell } from "@/components/ui";

export const metadata = { title: "About Handed" };

export default function About() {
  return (
    <AppShell current="/about">
      <div className="page-head">
        <div>
          <p className="kick">About</p>
          <h1>How Handed works</h1>
        </div>
        <span className="chip">Testnet</span>
      </div>
      <div className="grid max-w-[760px] gap-5">
        <section className="card grid gap-3">
          <h2 className="disp text-[24px] font-bold">A pay link that holds the money safely</h2>
          <p>
            You send your client a Handed link. They pay it, and the money is held by a Fiber hold invoice, not sitting
            in anyone’s pocket. When the client approves, or the review window ends with no dispute, the money is released
            to your balance. If the client disputes, it stays held for review. If it’s refunded, it goes back.
          </p>
        </section>
        <section className="card grid gap-3">
          <h2 className="disp text-[24px] font-bold">Setting up</h2>
          <p>
            You sign in with a wallet through KeyWay (an email code, nothing to install) and choose the name your clients
            see. No demo account is made for you: the dashboard is yours once you’ve connected.
          </p>
        </section>
        <section className="card grid gap-3">
          <h2 className="disp text-[24px] font-bold">Withdraw to wallet</h2>
          <p>
            Released money can be withdrawn to your own wallet. You make a Fiber invoice in your wallet for the amount,
            paste it into Handed, and Handed pays it out over Fiber. Only released money can be withdrawn, never held money,
            and each invoice can be used once. From your wallet you can move it onward on any other platform.
          </p>
          <p className="quiet">Cashing out straight to a local bank is not built yet. It’s on the roadmap.</p>
        </section>
        <section className="card grid gap-3">
          <h2 className="disp text-[24px] font-bold">Fees</h2>
          <p>Your first 3 payments are free. After that Handed keeps 0.5%. There is no fee for withdrawing on testnet.</p>
        </section>
        <section className="card grid gap-3">
          <h2 className="disp text-[24px] font-bold">Testnet</h2>
          <p>
            This is a testnet build for the Nervos Fiber hackathon. The money is test CKB with no real value.
          </p>
          <p>
            Just trying it? You can skip the wallet at setup, and on any pay link a Handed test wallet can pay for you
            (up to 2 CKB). Money from a test payment can’t be withdrawn.
          </p>
          <p className="quiet">
            Light or dark: use the switch in the menu. <Link href="/" className="underline">Back to the Handed website</Link>
          </p>
        </section>
      </div>
    </AppShell>
  );
}
