import type { ReactNode } from "react";
import { Bot, ShieldCheck, BookOpen, TicketCheck } from "lucide-react";

/**
 * Split-screen auth layout: brand panel (dark navy, enterprise) + form panel.
 * On mobile only the form panel is shown.
 */
export function AuthLayout({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-semibold leading-tight text-white">IT Copilot</p>
            <p className="text-xs text-sidebar-foreground/60">Enterprise IT Support</p>
          </div>
        </div>

        <div>
          <h2 className="max-w-md text-3xl font-semibold leading-snug text-white">
            Resolve IT issues faster with an AI copilot grounded in your knowledge base.
          </h2>
          <ul className="mt-8 space-y-4 text-sm text-sidebar-foreground/80">
            <li className="flex items-start gap-3">
              <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-sidebar-primary" />
              <span>Answers cited from verified internal documentation — never made up.</span>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-sidebar-primary" />
              <span>Sensitive operations require human approval before execution.</span>
            </li>
            <li className="flex items-start gap-3">
              <TicketCheck className="mt-0.5 h-5 w-5 shrink-0 text-sidebar-primary" />
              <span>Automatic ticket creation and escalation when the AI can’t resolve it.</span>
            </li>
          </ul>
        </div>

        <p className="text-xs text-sidebar-foreground/50">
          © {new Date().getFullYear()} IT Copilot · Internal use only
        </p>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Bot className="h-6 w-6" />
              </div>
              <p className="text-base font-semibold">IT Copilot</p>
            </div>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
