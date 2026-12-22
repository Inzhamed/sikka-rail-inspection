import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/app/services";
import { ErrorNotice } from "@/components/error-notice";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ui } from "@/content/ui";
import { useDeleteUser } from "@/features/users/queries";
import type { User } from "@/lib/api/types";
import { formatDate } from "@/lib/dates";

export function UserTable({ users, onEdit }: { users: User[]; onEdit: (user: User) => void }) {
  const { user: me } = useSession();
  const remove = useDeleteUser();
  const [toDelete, setToDelete] = useState<User | null>(null);
  const copy = ui.confirm.deleteUser;

  return (
    <div className="space-y-3">
      {remove.isError && <ErrorNotice error={remove.error} action="deleteUser" />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{ui.users.name}</TableHead>
            <TableHead>{ui.users.email}</TableHead>
            <TableHead>{ui.users.role}</TableHead>
            <TableHead>{ui.users.joined}</TableHead>
            <TableHead>
              <span className="sr-only">{ui.users.edit}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => (
            <TableRow key={user.id}>
              <TableCell className="font-semibold">
                {user.name}
                {user.id === me?.id && ` (${ui.users.you})`}
              </TableCell>
              <TableCell>{user.email}</TableCell>
              <TableCell>{ui.users.roles[user.role]}</TableCell>
              <TableCell>{user.createdAt && formatDate(user.createdAt)}</TableCell>
              <TableCell className="whitespace-nowrap text-right">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onEdit(user)}
                  aria-label={`${ui.users.edit}: ${user.name}`}
                >
                  <Pencil aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={user.id === me?.id}
                  onClick={() => setToDelete(user)}
                  aria-label={`${copy.confirm}: ${user.name}`}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.title(toDelete?.name ?? "")}</AlertDialogTitle>
            <AlertDialogDescription>{copy.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                toDelete && remove.mutate(toDelete.id, { onSuccess: () => toast(ui.toast.accountDeleted) })
              }
            >
              {copy.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
