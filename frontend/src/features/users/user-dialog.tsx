import { useState } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ui } from "@/content/ui";
import { useSaveUser } from "@/features/users/queries";
import type { StaffRole, User } from "@/lib/api/types";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/password";

const copy = ui.users;
const ROLES: StaffRole[] = ["technician", "admin"];

interface UserDialogProps {
  /** Null to add someone. */
  user: User | null;
  open: boolean;
  onClose: () => void;
}

export function UserDialog({ user, open, onClose }: UserDialogProps) {
  const save = useSaveUser();
  const [form, setForm] = useState({
    name: user?.name ?? "",
    email: user?.email ?? "",
    role: (user?.role === "admin" ? "admin" : "technician") as StaffRole,
    password: "",
  });
  const problem = passwordProblem(form.password);
  const valid = form.name.trim() && form.email.trim() && !problem && (user || form.password);

  const submit = () => {
    const details = { name: form.name.trim(), email: form.email.trim(), role: form.role };
    save.mutate(
      user
        ? { id: user.id, changes: { ...details, ...(form.password && { password: form.password }) } }
        : { id: null, user: { ...details, password: form.password } },
      {
        onSuccess: () => {
          toast(user ? ui.toast.userSaved : ui.toast.userAdded);
          onClose();
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{user ? copy.edit : copy.add}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="user-name">{copy.name}</Label>
            <Input
              id="user-name"
              value={form.name}
              maxLength={80}
              required
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="user-email">{copy.email}</Label>
            <Input
              id="user-email"
              type="email"
              value={form.email}
              required
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="user-role">{copy.role}</Label>
            <Select value={form.role} onValueChange={(role) => setForm({ ...form, role: role as StaffRole })}>
              <SelectTrigger id="user-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((role) => (
                  <SelectItem key={role} value={role}>
                    {copy.roles[role]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">{copy.roleHelp[form.role]}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="user-password">{user ? copy.newPassword : copy.password}</Label>
            <Input
              id="user-password"
              type="password"
              autoComplete="new-password"
              aria-describedby="user-password-hint"
              value={form.password}
              required={!user}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
            />
            <p id="user-password-hint" className="text-sm text-muted-foreground">
              {problem ?? (user ? copy.newPasswordHint : ui.settings.passwordHint(MIN_PASSWORD_LENGTH))}
            </p>
          </div>
          {save.isError && <ErrorNotice error={save.error} action="saveUser" />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {ui.common.close}
            </Button>
            <Button type="submit" disabled={!valid || save.isPending}>
              {copy.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
