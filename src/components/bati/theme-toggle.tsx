import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { currentTheme, setTheme, type Theme } from "@/features/bati/theme";

/** Switches between the light and dark themes. */
export function ThemeToggle({ className }: { className?: string }) {
  // Rendered on the server as light; the real theme is read after hydration.
  const [theme, setState] = useState<Theme>("light");
  useEffect(() => setState(currentTheme()), []);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={() => {
        setTheme(next);
        setState(next);
      }}
    >
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
    </Button>
  );
}
