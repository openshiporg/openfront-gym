import { cn } from "@/lib/utils";
import { Syne } from "next/font/google";
import { LogoIcon } from "./LogoIcon";

const syne = Syne({
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: false,
});

const LOGO_COLOR = "#8b5cf6";

interface LogoProps {
  className?: string;
  textClassName?: string;
  iconClassName?: string;
  variant?: "default" | "sidebar";
  /** The club's own name, shown beside the product mark so staff see whose workspace this is. */
  clubName?: string | null;
}

export const Logo = ({
  className,
  textClassName,
  iconClassName,
  variant = "default",
  clubName,
}: LogoProps) => {
  const isSidebar = variant === "sidebar";
  const club = clubName?.trim();

  if (club) {
    return (
      <div className={cn(className, "flex min-w-0 items-center text-left", isSidebar ? "gap-2" : "gap-3")}>
        <LogoIcon className={cn("shrink-0", isSidebar ? "size-5" : "size-8", iconClassName)} color={LOGO_COLOR} suffix="-club" />
        <div className="flex min-w-0 flex-col justify-center">
          <span className={cn(textClassName, "truncate font-semibold text-foreground", isSidebar ? "text-sm leading-tight" : "text-lg leading-tight")}>
            {club}
          </span>
          <span className={cn("truncate text-muted-foreground", isSidebar ? "text-[11px] leading-tight" : "text-xs")}>
            Staff · Openfront Gym
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        className,
        "flex items-center text-left",
        isSidebar ? "gap-1.5" : "gap-3",
      )}
    >
      <LogoIcon
        className={cn("shrink-0", isSidebar ? "size-5" : "size-8", iconClassName)}
        color={LOGO_COLOR}
        suffix="-full"
      />
      <div className={cn("flex flex-col justify-center", isSidebar ? "-mt-0.5" : "-mt-1")}>
        <span
          className={cn(
            syne.className,
            textClassName,
            "font-semibold tracking-tight text-foreground",
            isSidebar ? "text-[15px] leading-none" : "text-xl",
          )}
        >
          open<span className="font-normal">front</span>
        </span>
        <span
          className={cn(
            syne.className,
            "font-bold uppercase text-muted-foreground",
            isSidebar
              ? "mt-0.5 text-[8px] leading-none tracking-[0.14em]"
              : "text-[10px] tracking-wider",
          )}
        >
          Gym
        </span>
      </div>
    </div>
  );
};

export { LogoIcon };
