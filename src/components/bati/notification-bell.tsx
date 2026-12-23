import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type Notification = {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  created_at: string;
  read_at: string | null;
};

const notificationsKey = ["bati-notifications"] as const;

export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return new Date(iso).toLocaleDateString();
}

async function loadNotifications() {
  const db = supabase as any;
  const [list, unread] = await Promise.all([
    db
      .from("notifications")
      .select("id,kind,title,body,link,created_at,read_at")
      .order("created_at", { ascending: false })
      .limit(30),
    db.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  if (list.error) throw new Error(list.error.message);
  return { items: (list.data ?? []) as Notification[], unread: unread.count ?? 0 };
}

/** Top-bar bell: unread count, recent notifications, mark as read. */
export function NotificationBell({ demo }: { demo: boolean }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isError } = useQuery({
    queryKey: notificationsKey,
    queryFn: loadNotifications,
    enabled: !demo,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });
  const unread = data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !panel.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function markRead(ids: string[] | "all") {
    const db = supabase as any;
    const query = db
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .is("read_at", null);
    await (ids === "all" ? query : query.in("id", ids));
    await queryClient.invalidateQueries({ queryKey: notificationsKey });
  }

  async function openNotification(item: Notification) {
    setOpen(false);
    if (!item.read_at) void markRead([item.id]);
    if (item.link) await navigate({ to: item.link as any });
  }

  return (
    <div className="relative" ref={panel}>
      <Button
        variant="ghost"
        size="icon"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Bell size={17} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-destructive px-1 text-center text-[10px] font-semibold leading-[18px] text-destructive-foreground">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Button>
      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 top-11 z-[60] w-[360px] max-w-[calc(100vw-24px)] rounded-lg border bg-card shadow-lg"
        >
          <div className="flex items-center justify-between border-b px-4 py-3">
            <strong className="text-sm">Notifications</strong>
            {unread > 0 && (
              <button className="text-xs underline" onClick={() => void markRead("all")}>
                Mark all as read
              </button>
            )}
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {demo ? (
              <p className="p-4 text-sm text-muted-foreground">
                Demonstration: Nexus Payments is awaiting assessment review.
              </p>
            ) : isError ? (
              <p className="p-4 text-sm text-muted-foreground">
                Notifications could not be loaded.
              </p>
            ) : !data?.items.length ? (
              <p className="p-4 text-sm text-muted-foreground">You have no notifications yet.</p>
            ) : (
              <ul>
                {data.items.map((item) => (
                  <li key={item.id} className="border-b last:border-b-0">
                    <button
                      className={`block w-full px-4 py-3 text-left hover:bg-muted/60 ${item.read_at ? "" : "bg-primary/5"}`}
                      onClick={() => void openNotification(item)}
                    >
                      <span className="flex items-start gap-2">
                        {!item.read_at && (
                          <span
                            aria-label="Unread"
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                          />
                        )}
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">{item.title}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {item.body}
                          </span>
                          <span className="mt-1 block text-[11px] text-muted-foreground">
                            {timeAgo(item.created_at)}
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
