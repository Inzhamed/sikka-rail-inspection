import { useState } from "react";
import { ArrowLeft, Loader2, ScanSearch } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { BrandMark, BrandName } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useMeta } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { errorMessage } from "@/lib/api";

export default function LoginPage() {
  const { user, login, loginDemo } = useAuth();
  const { data: meta } = useMeta();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState<"login" | "demo" | null>(null);

  const from = (location.state as { from?: { pathname: string; search: string } } | null)?.from;
  const destination = from ? `${from.pathname}${from.search ?? ""}` : "/dashboard";

  if (user) return <Navigate to={destination} replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending("login");
    try {
      await login(email, password);
      navigate(destination, { replace: true });
    } catch (error) {
      toast.error(errorMessage(error, "Could not sign in"));
    } finally {
      setPending(null);
    }
  };

  const demo = async () => {
    setPending("demo");
    try {
      await loginDemo();
      navigate("/detect", { replace: true });
    } catch (error) {
      toast.error(errorMessage(error, "Could not start the demo"));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/30 p-4">
      <Link to="/" className="mb-6 flex items-center gap-2">
        <BrandMark className="h-8 w-8" />
        <BrandName className="text-lg" />
      </Link>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>For maintenance staff and administrators.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={pending !== null}>
              {pending === "login" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Sign in
            </Button>
          </form>
          {meta?.demoEnabled !== false && (
            <>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <Separator className="flex-1" />
                or
                <Separator className="flex-1" />
              </div>
              <Button variant="outline" className="w-full" onClick={demo} disabled={pending !== null}>
                {pending === "demo" ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <ScanSearch className="mr-2 h-4 w-4" />
                )}
                Explore the demo, no account needed
              </Button>
            </>
          )}
        </CardContent>
      </Card>
      <Button variant="link" size="sm" className="mt-4 text-muted-foreground" asChild>
        <Link to="/">
          <ArrowLeft className="mr-1 h-4 w-4" />
          About the project
        </Link>
      </Button>
    </div>
  );
}
