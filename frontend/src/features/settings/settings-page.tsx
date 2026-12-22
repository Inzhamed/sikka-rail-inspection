import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/app/services";
import { useTheme, type Theme } from "@/app/theme";
import { ErrorNotice } from "@/components/error-notice";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ui } from "@/content/ui";
import { api } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/password";

const copy = ui.settings;

export default function SettingsPage() {
  return (
    <div className="max-w-2xl space-y-8 p-4 md:p-6">
      <PageHeader title={copy.title} />
      <Profile />
      <Password />
      <Appearance />
    </div>
  );
}

function Profile() {
  const { user, updateUser } = useSession();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const save = useMutation({
    mutationFn: () => api.updateProfile({ name: name.trim(), email: email.trim() }),
    onSuccess: (updated) => {
      updateUser(updated);
      toast(ui.toast.profileSaved);
    },
  });
  const changed = name.trim() !== user?.name || email.trim() !== user?.email;

  return (
    <form
      className="space-y-4 border-t pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <h2 className="text-xl font-semibold">{copy.profile}</h2>
      <p className="text-muted-foreground">{copy.profileHint}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="name">{ui.users.name}</Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">{ui.users.email}</Label>
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
      </div>
      {save.isError && <ErrorNotice error={save.error} action="saveProfile" />}
      <Button type="submit" disabled={!changed || !name.trim() || save.isPending}>
        {copy.saveProfile}
      </Button>
    </form>
  );
}

function Password() {
  const { changePassword } = useSession();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const save = useMutation({
    mutationFn: () => changePassword(current, next),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setConfirm("");
      toast(ui.toast.passwordChanged);
    },
  });
  const problem = passwordProblem(next) ?? (confirm && next !== confirm ? copy.passwordMismatch : null);

  const field = (id: string, label: string, value: string, onChange: (value: string) => void, complete: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        autoComplete={complete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
      />
    </div>
  );

  return (
    <form
      className="space-y-4 border-t pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!problem && next === confirm) save.mutate();
      }}
    >
      <h2 className="text-xl font-semibold">{copy.passwordSection}</h2>
      {field("current", copy.currentPassword, current, setCurrent, "current-password")}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("new", copy.newPassword, next, setNext, "new-password")}
        {field("confirm", copy.confirmPassword, confirm, setConfirm, "new-password")}
      </div>
      <p role={problem ? "alert" : undefined} className={cn(problem ? "font-semibold" : "text-muted-foreground")}>
        {problem ?? copy.passwordHint(MIN_PASSWORD_LENGTH)}
      </p>
      {save.isError && <ErrorNotice error={save.error} action="changePassword" />}
      <Button type="submit" disabled={!current || !next || !confirm || problem !== null || save.isPending}>
        {copy.changePassword}
      </Button>
    </form>
  );
}

const THEMES: Theme[] = ["light", "dark", "system"];

function Appearance() {
  const { theme, setTheme } = useTheme();
  return (
    <fieldset className="border-t pt-4">
      <legend className="float-left mb-3 w-full text-xl font-semibold">{copy.appearance}</legend>
      <div className="clear-both flex flex-wrap gap-2">
        {THEMES.map((value) => (
          <Button
            key={value}
            variant={theme === value ? "default" : "outline"}
            aria-pressed={theme === value}
            onClick={() => setTheme(value)}
          >
            {ui.nav.themes[value]}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
