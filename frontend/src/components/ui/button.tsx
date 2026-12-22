import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { Link, type LinkProps } from "react-router";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline: "border border-input bg-card hover:bg-accent",
        ghost: "hover:bg-accent",
        link: "text-link underline underline-offset-4 hover:no-underline",
        /** Ink, not red: red is reserved for damage. The dialog around it says what is deleted. */
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
      },
      // At least 44 px high on touch screens.
      size: {
        default: "h-11 px-4 md:h-10",
        sm: "h-11 px-3 text-sm md:h-9",
        lg: "h-12 px-6 text-lg",
        icon: "size-11 md:size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type Look = VariantProps<typeof buttonVariants>;

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, Look {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...props }, ref) => (
  <button className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
));
Button.displayName = "Button";

/** Goes to another page, so it is a link that looks like a button. */
function ButtonLink({ className, variant, size, ...props }: LinkProps & Look) {
  return <Link className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, ButtonLink, buttonVariants };
