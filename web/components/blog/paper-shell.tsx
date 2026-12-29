import type { ReactNode } from "react";
import "./broadsheet.css";

type PaperShellProps = {
  children: ReactNode;
  className?: string;
};

/** E-ink / broadsheet reading surface. Does not wrap the global site header. */
export function PaperShell({ children, className = "" }: PaperShellProps) {
  return (
    <div className={`blog-paper flex-1 ${className}`.trim()}>
      {children}
    </div>
  );
}
