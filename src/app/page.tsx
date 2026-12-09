import Link from "next/link";
import { ASSET_LABEL } from "@/lib/display";
import { FEE_RATE, FREE_COUNT, RELEASE_WINDOW_MS } from "@/lib/config";
import { FeePanel } from "@/components/trust";

export const dynamic = "force-dynamic";

const WB_Q3_2025 =
  "https://remittanceprices.worldbank.org/sites/default/files/2026-04/RPW_main_report_and_annex_Q325.pdf";
const UPWORK_FIXED =
  "https://support.upwork.com/hc/en-us/articles/211063718-How-payments-for-milestones-and-fixed-price-contracts-work";

export default function Landing() {
  const windowHours = Math.round(RELEASE_WINDOW_MS / 3_600_000);
  const fees = { rate: FEE_RATE, freeCount: FREE_COUNT, windowHours };
  return (
    <div className="landing-root">
      <header className="l-nav">
        <Link href="/" aria-label="Handed home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/lockup-light.svg" alt="Handed" className="lockup" />
        </Link>
        <nav>
          <a href="#how" className="hide-sm">How it works</a>
          <a href="#fees" className="hide-sm">Fees</a>
          <a href="#roadmap" className="hide-sm">Roadmap</a>
          <Link href="/dashboard" className="l-open">
            Open app
          </Link>
        </nav>
      </header>

      <section className="l-hero">
        <span className="l-chip">
          <b>Testnet</b> Live on the Fiber Network testnet
        </span>
        <h1 className="l-h1">
          Send a link.
          <br />
          <em>Get paid for the work.</em>
        </h1>
        <p className="l-sub">
          Your client pays one link. The money is held, not sent, until they approve, or for {windowHours} hours if
          they say nothing. Then it’s yours.
        </p>
        <div className="l-ctas">
          <Link href="/new" className="btn">
            Create a pay link
          </Link>
          <Link href="/dashboard" className="btn btn-ghost">
            Open your dashboard
          </Link>
        </div>
        <p className="asset mt-4">Amounts in this demo are {ASSET_LABEL.toLowerCase()}.</p>
        <div className="l-stage">
          <div className="frame">
            <div className="bar">
              <i />
              <i />
              <i />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/app-home-1440-dark.jpg" alt="The Handed dashboard (design preview, fictional names and figures)" />
          </div>
          <p className="asset mt-3">Design preview. The names and figures in this picture are fictional.</p>
        </div>
      </section>

      <div className="l-dark">
        <section className="l-sec" id="why">
          <span className="l-chip2">
            <i /> Why it exists
          </span>
          <h2 className="wide-h">
            Delivered work. <em>Late money.</em>
          </h2>
          <p className="sub">
            I asked three Nigerian creators how they get paid. One sold ₦10,000 of goods on credit and never got it
            back. Another was paid upfront, then refused the rest when the client’s project did badly. Two of the
            three said escrow would make them feel safer. All three said the way the client pays has to feel safe.
          </p>
        </section>

        <section className="l-sec" id="how">
          <span className="l-chip2">
            <i /> How it works
          </span>
          <h2>
            One link. <em>Four steps.</em>
          </h2>
          <div className="l-steps four mt-10">
            {[
              ["01", "Create a link", "Enter the amount and what it’s for. Split a big job into milestones."],
              ["02", "Your client pays", "From a KeyWay wallet (email sign-in) or any Fiber wallet. No Handed account."],
              ["03", "The money is held", "Your client can’t pull it back. It sits in the payment, on Fiber."],
              ["04", "You get paid", `When they approve, or automatically after ${windowHours} hours.`],
            ].map(([n, t, d]) => (
              <div key={n}>
                <small>{n}</small>
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="l-sec" id="escrow">
          <span className="l-chip2">
            <i /> Escrow
          </span>
          <h2 className="wide-h">
            Silence is not a veto. <em>Problems need a reason.</em>
          </h2>
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {[
              ["Auto-release", `No reply in ${windowHours} hours? It’s released. Both sides see the countdown.`],
              ["Report a problem", "While the money is held, the client can report a problem with a written reason. We review it within 24 hours: release or full refund."],
              ["Milestones", "Each milestone is its own held payment, so one problem holds up one part only."],
              ["Track record", "Before paying, the client sees how many of your payments were paid, approved and disputed."],
            ].map(([t, d]) => (
              <div key={t} className="l-glass">
                <h3>{t}</h3>
                <p className="mt-2">{d}</p>
              </div>
            ))}
          </div>
          <p className="source mt-6">
            For comparison, Upwork holds fixed-price milestone payments for a security period after the client approves (
            <a href={UPWORK_FIXED} target="_blank" rel="noreferrer">
              Upwork help
            </a>
            ).
          </p>
        </section>

        <section className="l-sec" id="fees">
          <span className="l-chip2">
            <i /> Fees
          </span>
          <h2 className="wide-h">
            No surprises. <em>Here’s every charge.</em>
          </h2>
          <div className="mx-auto mt-10 max-w-2xl text-left">
            <FeePanel fees={fees} title="What Handed charges" />
          </div>
          <p className="source mt-4">
            We don’t claim to be cheaper than every other way to get paid. For context: sending $200 to Sub-Saharan
            Africa cost 8.46% on average in Q3 2025, a regional average (
            <a href={WB_Q3_2025} target="_blank" rel="noreferrer">
              World Bank
            </a>
            ).
          </p>
        </section>

        <section className="l-sec" id="measured">
          <span className="l-chip2">
            <i /> Measured on testnet
          </span>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              ["1.0–1.25 s", "From the client paying to the money being held"],
              ["0.9 s", "To release a held payment"],
              ["1.6 s", "To refund a held payment, with no fee"],
            ].map(([v, d]) => (
              <div key={d} className="l-glass">
                <div className="stat">{v}</div>
                <p className="mt-2">{d}</p>
              </div>
            ))}
          </div>
          <p className="source mt-4">Our own measurements on Fiber testnet, 4 Dec 2026, 1 testnet CKB per payment.</p>
        </section>

        <section className="l-sec" id="roadmap">
          <span className="l-chip2">
            <i /> Roadmap
          </span>
          <h2>
            What’s next. <em>From the survey.</em>
          </h2>
          <div className="road">
            <div className="l-glass now">
              <small className="ph">NOW · TESTNET</small>
              <h3 className="mt-2">Escrow pay links</h3>
              <ul>
                <li>Hold, approve, auto-release, report, refund</li>
                <li>Milestones and track record</li>
                <li>KeyWay and any Fiber wallet (QR)</li>
              </ul>
            </div>
            <div className="l-glass">
              <small className="ph">NEXT</small>
              <h3 className="mt-2">Easier for clients</h3>
              <ul>
                <li>Card or bank pay-in for clients</li>
                <li>Cash-out to a local bank</li>
                <li>RUSD dollars instead of testnet CKB</li>
              </ul>
            </div>
            <div className="l-glass">
              <small className="ph">LATER</small>
              <h3 className="mt-2">Choice</h3>
              <ul>
                <li>Optional “direct” mode, no escrow, for trusted clients</li>
                <li>A flat-fee option to test</li>
                <li>Mainnet</li>
              </ul>
            </div>
          </div>
        </section>

        <footer className="l-foot">
          <p>
            Handed runs on the Fiber Network testnet. {ASSET_LABEL}. Built by Douglas Godwin Michael and David Effiong for
            the Fiber “Show Me the Use Case” hackathon, December 2026.
          </p>
        </footer>
      </div>
    </div>
  );
}
