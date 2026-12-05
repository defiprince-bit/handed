import Link from "next/link";
import { ASSET_LABEL } from "@/lib/display";
import { FEE_RATE, FREE_COUNT, RELEASE_WINDOW_MS } from "@/lib/config";

export const dynamic = "force-dynamic";

const WB_Q3_2025 =
  "https://remittanceprices.worldbank.org/sites/default/files/2026-04/RPW_main_report_and_annex_Q325.pdf";
const WB_US_NG = "https://remittanceprices.worldbank.org/corridor/United%20States/Nigeria";
const WB_GIG =
  "https://documents1.worldbank.org/curated/en/099071923114013489/txt/P17730209c9c9502009d3b037c5b7495b42.txt";
const UPWORK_FIXED =
  "https://support.upwork.com/hc/en-us/articles/211063718-How-payments-for-milestones-and-fixed-price-contracts-work";

export default function Landing() {
  const windowHours = Math.round(RELEASE_WINDOW_MS / 3_600_000);
  const pct = `${(FEE_RATE * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  return (
    <div className="shell wide">
      <header className="mb-14 flex items-center justify-between gap-4">
        <span className="wordmark">Handed</span>
        <nav className="flex gap-2">
          <Link href="/dashboard" className="btn btn-ghost">
            Dashboard
          </Link>
          <Link href="/new" className="btn">
            Request a payment
          </Link>
        </nav>
      </header>

      <section className="mb-20 max-w-3xl">
        <p className="eyebrow mb-4">Pay links with escrow, on the Fiber Network</p>
        <h1 className="hero mb-6">Get paid by a link. Held safely until the work is approved.</h1>
        <p className="mb-8 text-lg text-[var(--muted)]">
          Send your client one link. They pay from a browser wallet, no Handed account needed. The money is
          held in escrow and released to you when they approve, or automatically after {windowHours} hours if
          they say nothing.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/new" className="btn">
            Create a pay link
          </Link>
          <Link href="/dashboard" className="btn btn-ghost">
            Open your dashboard
          </Link>
        </div>
        <p className="asset mt-4">Live on Fiber testnet. Amounts are {ASSET_LABEL.toLowerCase()}.</p>
      </section>

      <section className="mb-20 grid gap-6 md:grid-cols-2">
        <div>
          <p className="eyebrow mb-3">The problem</p>
          <h2 className="section-title mb-4">Freelancers wait, pay to get paid, and carry the risk.</h2>
          <p className="quiet">
            A client can take the work and go quiet. Platforms protect you, but hold the money for days. Sending
            money across borders is costly in many regions.
          </p>
        </div>
        <div className="grid gap-3">
          <div className="card !p-5">
            <div className="stat">8.46%</div>
            <p className="quiet">
              Average cost of sending $200 to Sub-Saharan Africa, the most expensive receiving region (global
              average 6.36%).
            </p>
            <p className="source mt-2">
              World Bank, Remittance Prices Worldwide, Q3 2025, regional average.{" "}
              <a href={WB_Q3_2025} target="_blank" rel="noreferrer">Source</a>
            </p>
          </div>
          <div className="card !p-5">
            <div className="stat">154M–435M</div>
            <p className="quiet">Online gig workers worldwide, about 21.7M of them in Sub-Saharan Africa.</p>
            <p className="source mt-2">
              World Bank, Working Without Borders.{" "}
              <a href={WB_GIG} target="_blank" rel="noreferrer">Source</a>
            </p>
          </div>
          <p className="source">
            Not every route is expensive: US to Nigeria averages 2.72% (
            <a href={WB_US_NG} target="_blank" rel="noreferrer">World Bank</a>). There, what Handed adds is the
            escrow and the speed, not a lower price.
          </p>
        </div>
      </section>

      <section className="mb-20">
        <p className="eyebrow mb-3">How Handed works</p>
        <h2 className="section-title mb-8">One link, four steps.</h2>
        <ol className="grid gap-4 md:grid-cols-4">
          {[
            ["Create a link", "Enter the amount and what it’s for. Split a big job into milestones."],
            ["Your client pays", "From a browser wallet (CKB KeyWay). No account with us, no app to install."],
            ["The money is held", "Your client can’t pull it back. Only Handed can release it or refund it."],
            [
              "You get paid",
              `When your client approves, or automatically after ${windowHours} hours if they don’t reply.`,
            ],
          ].map(([t, d], i) => (
            <li key={t} className="card !p-5">
              <p className="step-num mb-2">0{i + 1}</p>
              <h3 className="mb-2 font-semibold">{t}</h3>
              <p className="quiet">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mb-20 grid gap-6 md:grid-cols-2">
        <div>
          <p className="eyebrow mb-3">Escrow that protects the freelancer</p>
          <h2 className="section-title mb-4">Silence is not a veto.</h2>
          <p className="quiet mb-4">
            Each payment is a Fiber hold invoice: the client’s money is locked in the payment itself, and only
            Handed holds the key that releases it.
          </p>
          <p className="source">
            For comparison, Upwork holds fixed-price milestone payments for a security period after the client
            approves (<a href={UPWORK_FIXED} target="_blank" rel="noreferrer">Upwork help</a>).
          </p>
        </div>
        <ul className="grid gap-3">
          {[
            ["Auto-release", `No reply in ${windowHours} hours? It’s released to you.`],
            ["Disputes need a reason", "Your client can report a problem only with a written reason, inside the window. We review it and either release or refund."],
            ["Milestones", "Each milestone is its own held payment, so a problem holds up one part, not the whole job."],
            ["Client track record", "See how often a client has paid, approved, disputed or been auto-released."],
          ].map(([t, d]) => (
            <li key={t} className="card !p-4">
              <h3 className="font-semibold">{t}</h3>
              <p className="quiet">{d}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-20 grid gap-6 md:grid-cols-2">
        <div>
          <p className="eyebrow mb-3">The money plan</p>
          <h2 className="section-title mb-4">The freelancer pays a small fee when money lands.</h2>
          <p className="quiet">
            This is a proposal we’re testing with freelancers, not a final price.
          </p>
        </div>
        <div className="card grid gap-3">
          <div className="row">
            <span>Our fee, paid by the freelancer</span>
            <span>{pct} per payment received (proposal)</span>
          </div>
          <div className="row">
            <span>First payments</span>
            <span>First {FREE_COUNT} free</span>
          </div>
          <div className="row">
            <span>Network fee</span>
            <span>Paid by the client</span>
          </div>
          <p className="source">
            Measured on Fiber testnet (4 Dec 2026): sending 1 testnet CKB across two hops cost the client 0.002001
            CKB in routing fees, and the freelancer received the full amount. Cash-out to a local bank is coming
            later.
          </p>
        </div>
      </section>

      <section className="mb-20">
        <p className="eyebrow mb-3">Measured on Fiber testnet</p>
        <div className="grid gap-3 md:grid-cols-3">
          {[
            ["1.0–1.25 s", "From the client paying to the money being held"],
            ["0.9 s", "To release a held payment to the freelancer"],
            ["1.6 s", "To refund a held payment; the client is charged no fee"],
          ].map(([v, d]) => (
            <div key={d} className="card-dark">
              <div className="stat">{v}</div>
              <p className="text-sm text-[var(--lilac)]">{d}</p>
            </div>
          ))}
        </div>
        <p className="source mt-3">
          Our own measurements, 4 Dec 2026, 1 testnet CKB per payment. Details in the project’s testnet findings.
        </p>
      </section>

      <footer className="border-t border-[var(--hairline)] pt-6 text-sm text-[var(--muted)]">
        <p>
          Handed runs on the Fiber Network testnet. {ASSET_LABEL}. Client wallet: CKB KeyWay. Built for the Fiber
          “Show Me the Use Case” hackathon, December 2026.
        </p>
      </footer>
    </div>
  );
}
