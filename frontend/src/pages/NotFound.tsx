import { Link } from "react-router-dom";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
      <BrandMark className="h-10 w-10" />
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-muted-foreground">This track does not lead anywhere.</p>
      <Button asChild>
        <Link to="/">Back to the start</Link>
      </Button>
    </div>
  );
}
