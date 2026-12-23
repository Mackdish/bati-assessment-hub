import { createFileRoute, Link } from "@tanstack/react-router";
import { ThemeToggle } from "@/components/bati/theme-toggle";
import {
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  ClipboardCheck,
  UsersRound,
  LockKeyhole,
  BadgeCheck,
  FileCheck2,
  Gauge,
  PenLine,
  Building2,
  QrCode,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { batiHead } from "@/features/bati/routing";
import architectureUrl from "@/assets/bati-architecture.webp";

export const Route = createFileRoute("/")({
  head: () =>
    batiHead(
      "BATI™ AI Governance & Assessment",
      "Assess and evidence how well your organisation governs AI: 120 controls, an independent four-step sign-off and reports anyone can verify.",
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
        <nav className="landing-header-right" aria-label="Main">
          <a className="landing-nav-link" href="#how-it-works">
            How it works
          </a>
          <Link className="landing-nav-link" to="/verify">
            Verify a report
          </Link>
          <Link className="landing-nav-link" to="/guide">
            User guide
          </Link>
          <ThemeToggle className="landing-theme-toggle" />
          <Button asChild variant="outline">
            <Link to="/auth">
              Sign in <ArrowUpRight />
            </Link>
          </Button>
        </nav>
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
            <div className="landing-hero-actions">
              <Button asChild size="lg" className="landing-primary">
                <Link to="/signup">
                  Create your organisation <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="ghost" className="landing-secondary">
                <Link to="/verify">
                  <BadgeCheck /> Verify a report
                </Link>
              </Button>
            </div>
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
        <section id="how-it-works" className="landing-how" aria-labelledby="landing-how-title">
          <div className="landing-section-heading">
            <p className="landing-eyebrow">HOW IT WORKS</p>
            <h2 id="landing-how-title">
              From first control
              <br />
              to a result others can check.
            </h2>
            <p>
              Every assessment follows the same five steps, so results are comparable across
              organisations and over time.
            </p>
          </div>
          <ol className="landing-steps">
            {[
              {
                icon: Building2,
                title: "Set up",
                text: "Create your organisation and invite your team. Each person gets a role, from viewer to board member.",
              },
              {
                icon: ClipboardCheck,
                title: "Assess",
                text: "Your own assessors — or an independent Backspace AI Trust assessor — score all 120 BATI controls and link the evidence behind each one.",
              },
              {
                icon: Gauge,
                title: "Score",
                text: "The BATI engine weighs control effectiveness (70%), evidence (20%) and day-to-day operations (10%), and caps the score when a critical weakness is found.",
              },
              {
                icon: PenLine,
                title: "Sign off",
                text: "The assessor, an independent reviewer, management and the board sign the exact result, in that order.",
              },
              {
                icon: FileCheck2,
                title: "Issue and verify",
                text: "Board Report, Assessment Report and Trust Passport are issued with a code anyone can check.",
              },
            ].map((step, index) => (
              <li key={step.title}>
                <div className="landing-step-top">
                  <step.icon size={22} />
                  <span>{String(index + 1).padStart(2, "0")}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
          <div className="landing-levels" aria-label="BATI trust levels">
            <p>Every result maps to one of five trust levels</p>
            <ol>
              {[
                ["Nascent", "0–39"],
                ["Developing", "40–59"],
                ["Controlled", "60–74"],
                ["Managed", "75–89"],
                ["Advanced", "90–100"],
              ].map(([level, range]) => (
                <li key={level}>
                  <strong>{level}</strong>
                  <span>{range}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className="landing-reports" aria-labelledby="landing-reports-title">
          <div className="landing-reports-copy">
            <p className="landing-eyebrow">RESULTS OTHERS CAN CHECK</p>
            <h2 id="landing-reports-title">Assurance you can share with confidence.</h2>
            <p>
              Once all four sign-offs are recorded, BATI issues formal reports from a frozen copy of
              the signed result. Each carries a verification code, so a customer, partner or
              regulator can confirm in seconds that it is genuine and still valid.
            </p>
            <ul>
              <li>
                <strong>Board Report</strong> — the score, trust level and key risks for the board.
              </li>
              <li>
                <strong>Assessment Report</strong> — the full results, service by service, with the
                signed attestations.
              </li>
              <li>
                <strong>Trust Passport</strong> — a one-page attestation with a QR code, valid for
                12 months.
              </li>
            </ul>
            <Button asChild variant="outline">
              <Link to="/verify">
                Verify a report <ArrowRight />
              </Link>
            </Button>
          </div>
          <figure className="landing-passport" aria-label="Example Trust Passport">
            <span className="landing-passport-example">Example</span>
            <p className="landing-passport-kicker">BATI TRUST PASSPORT</p>
            <p className="landing-passport-org">Example Organisation Ltd</p>
            <p className="landing-passport-label">Trust level</p>
            <p className="landing-passport-level">Managed</p>
            <dl>
              <div>
                <dt>BATI score</dt>
                <dd>78.4 / 100</dd>
              </div>
              <div>
                <dt>Confidence</dt>
                <dd>High</dd>
              </div>
              <div>
                <dt>Valid until</dt>
                <dd>Dec 2027</dd>
              </div>
            </dl>
            <div className="landing-passport-code">
              <QrCode size={40} aria-hidden />
              <span>
                Verification code
                <strong>BATI-0000-0000-0000-0000</strong>
              </span>
            </div>
            <figcaption>Illustration only — not a real passport.</figcaption>
          </figure>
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
        <section className="landing-faq" aria-labelledby="landing-faq-title">
          <div>
            <p className="landing-eyebrow">QUESTIONS</p>
            <h2 id="landing-faq-title">Frequently asked questions</h2>
          </div>
          <div className="landing-faq-list">
            {[
              [
                "What is BATI?",
                "The Backspace AI Trust Index is a methodology for measuring how well an organisation governs, secures and operates its AI. It uses 120 controls grouped into ten services and five trust dimensions, and produces a score out of 100 and a trust level.",
              ],
              [
                "Who carries out the assessment?",
                "Your organisation can run the assessment itself: your administrator assigns team members as assessors and the whole process runs in your workspace. If you need independent assurance, request a Backspace AI Trust assessor. Reports say whether they are a self-assessment or an independent assessment, and so does the public verification page.",
              ],
              [
                "How is the score calculated?",
                "Control effectiveness counts for 70%, the strength of the evidence for 20% and operational assurance — model monitoring, incident handling and remediation — for 10%. Critical weaknesses cap the score however strong the rest is.",
              ],
              [
                "Is a BATI report a certification?",
                "No. A BATI report states an assessment result at its reference date. It is not regulatory approval, a licence or a legal certification.",
              ],
              [
                "How can someone check a report is genuine?",
                "Every issued report has a verification code. Anyone can enter it on the verification page, or scan the Trust Passport's QR code, to see whether it is valid, expired or revoked.",
              ],
              [
                "Is our data kept separate from other organisations?",
                "Yes. Each organisation's data is isolated in the database, and people only see the organisations they belong to, with the permissions of their role.",
              ],
            ].map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
            <p className="landing-faq-more">
              More detail is in the <Link to="/guide">user guide</Link>.
            </p>
          </div>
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
        <div className="landing-footer-brand">
          <Link to="/" aria-label="Backspace AI Trust home">
            <Brand />
          </Link>
          <span>Responsible AI. Measurable trust.</span>
        </div>
        <nav className="landing-footer-links" aria-label="Footer">
          <a href="#how-it-works">How it works</a>
          <Link to="/verify">Verify a report</Link>
          <Link to="/guide">User guide</Link>
          <Link to="/signup">Create your organisation</Link>
          <Link to="/auth">Sign in</Link>
        </nav>
        <p className="landing-disclaimer">
          © 2026 Backspace AI Trust™. BATI™ is an assessment methodology created by Backspace AI
          Trust. It is not regulatory approval or legal certification.
        </p>
      </footer>
    </div>
  );
}
