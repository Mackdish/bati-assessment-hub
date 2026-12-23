import { createFileRoute, Link } from "@tanstack/react-router";
import { ThemeToggle } from "@/components/bati/theme-toggle";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { UserGuideContent, guideSections } from "@/components/bati/user-guide";
import { batiHead } from "@/features/bati/routing";

export const Route = createFileRoute("/guide")({
  head: () =>
    batiHead(
      "User guide",
      "How the Backspace AI Trust platform works and how to use it, role by role.",
    ),
  component: GuidePage,
});

function GuidePage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link to="/" aria-label="Backspace AI Trust home">
            <Brand />
          </Link>
          <div className="flex gap-2">
            <ThemeToggle />
            <Button variant="ghost" asChild>
              <Link to="/verify">Verify a report</Link>
            </Button>
            <Button asChild>
              <Link to="/auth">Sign in</Link>
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-10 lg:grid-cols-[230px_1fr]">
        <nav aria-label="Guide contents" className="lg:sticky lg:top-6 lg:self-start">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Contents
          </p>
          <ol className="space-y-1 text-sm">
            {guideSections.map((s) => (
              <li key={s.id}>
                <a className="block rounded px-2 py-1 hover:bg-muted" href={`#${s.id}`}>
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <main className="min-w-0 max-w-3xl">
          <h1 className="text-3xl font-bold">BATI platform user guide</h1>
          <p className="mt-2 text-muted-foreground">
            An overview of how the Backspace AI Trust platform works, followed by step-by-step
            instructions for each role.
          </p>
          <div className="mt-8">
            <UserGuideContent />
          </div>
        </main>
      </div>
    </div>
  );
}
