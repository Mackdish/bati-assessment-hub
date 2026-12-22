import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  ClipboardCheck,
  UsersRound,
  LockKeyhole,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { batiHead } from "@/features/bati/routing";
import architectureUrl from "@/assets/bati-architecture.webp";

export const Route = createFileRoute("/")({
  head: () =>
    batiHead(
      "BATI™ AI Governance & Assessment",
      "Backspace AI Trust™ brings structure to enterprise AI governance with 120 assessment controls, ten service areas and secure role-based workspaces.",
    ),
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="bati-landing">
      <header className="landing-header">
        <Link to="/" aria-label="Backspace AI Trust home">
          <Brand />
        </Link>
        <div className="landing-header-right">
          <span>Enterprise AI governance</span>
          <Button asChild variant="ghost">
            <Link to="/guide">User guide</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/auth">
              Sign in <ArrowUpRight />
            </Link>
          </Button>
        </div>
      </header>
      <main>
        <section className="landing-hero" aria-labelledby="landing-title">
          <img className="landing-hero-image" src={architectureUrl} alt="" fetchPriority="high" />
          <div className="landing-hero-shade" />
          <div className="landing-hero-content">
            <p className="landing-eyebrow">
              <span /> GOVERNANCE. ASSURANCE. TRUST.
            </p>
            <h1 id="landing-title">
              Backspace
              <br />
              AI Trust<sup>™</sup>
            </h1>
            <p className="landing-hero-copy">
              A clear standard for responsible AI.
              <br />
              Assess your controls. Strengthen your governance.
              <br className="desktop-break" /> Build trust that stands up to scrutiny.
            </p>
            <Button asChild size="lg" className="landing-primary">
              <Link to="/signup">
                Create your organisation <ArrowRight />
              </Link>
            </Button>
            <p className="landing-access">
              <LockKeyhole size={13} /> Secure access for organisations and assessors
            </p>
          </div>
          <div className="landing-hero-caption">
            <span>THE BATI™ ASSESSMENT PLATFORM</span>
            <span>Built for accountable AI.</span>
          </div>
        </section>
        <section className="landing-foundation" aria-label="Assessment framework">
          <div className="landing-foundation-intro">
            <ShieldCheck />
            <span>
              A structured foundation
              <br />
              <strong>for enterprise AI trust.</strong>
            </span>
          </div>
          <div className="landing-stat">
            <strong>120</strong>
            <span>Assessment controls</span>
          </div>
          <div className="landing-stat">
            <strong>10</strong>
            <span>BATI service areas</span>
          </div>
          <div className="landing-stat">
            <strong>5</strong>
            <span>Trust dimensions</span>
          </div>
        </section>
        <section className="landing-overview">
          <div className="landing-section-heading">
            <p className="landing-eyebrow">FROM OVERSIGHT TO ASSURANCE</p>
            <h2>
              Confidence begins
              <br />
              with a clear assessment.
            </h2>
            <p>
              Bring your organisation and assessors together around a single, versioned methodology.
            </p>
          </div>
          <div className="landing-pillars">
            {[
              {
                icon: ShieldCheck,
                number: "01",
                title: "A consistent standard",
                text: "Assess AI governance against the BATI control framework, from regulatory alignment to operational resilience.",
              },
              {
                icon: ClipboardCheck,
                number: "02",
                title: "An accountable process",
                text: "Keep assessment scope, control evaluations, assignments and progress connected throughout the assessment lifecycle.",
              },
              {
                icon: UsersRound,
                number: "03",
                title: "The right access",
                text: "Dedicated workspaces for administrators, assessors and client organisations keep responsibilities clear.",
              },
            ].map((item) => (
              <article key={item.number}>
                <div className="landing-pillar-top">
                  <item.icon size={24} />
                  <span>{item.number}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="landing-sectors" aria-labelledby="landing-sectors-title">
          <div>
            <p className="landing-eyebrow">WHO IT IS FOR</p>
            <h2 id="landing-sectors-title">
              Built for organisations where
              <br />
              AI decisions carry weight.
            </h2>
          </div>
          <ul>
            {[
              "Banks",
              "Payment service providers",
              "Digital lenders",
              "Microfinance institutions",
              "InsurTechs",
              "FinTechs",
              "Enterprises",
            ].map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </section>
        <section className="landing-closing">
          <div>
            <p className="landing-eyebrow">YOUR NEXT STEP</p>
            <h2>Put AI governance into practice.</h2>
          </div>
          <Button asChild size="lg">
            <Link to="/signup">
              Get started with BATI <ArrowRight />
            </Link>
          </Button>
        </section>
      </main>
      <footer className="landing-footer">
        <Link to="/">
          <Brand />
        </Link>
        <p>© 2026 Backspace AI Trust™</p>
        <span>Responsible AI. Measurable trust.</span>
        <p className="landing-disclaimer">
          BATI™ is an assessment methodology created by Backspace AI Trust. It is not regulatory
          approval or legal certification.
        </p>
      </footer>
    </div>
  );
}
