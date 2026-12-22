import { useRef, useState } from "react";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { useDeleteUser } from "@/features/users/queries";
import type { User } from "@/lib/api/types";
import { formatDate } from "@/lib/dates";

/** Columns on a wide screen, stacked lines where names and emails would be cut off. One markup for both. */
const COLUMNS = "xl:grid xl:grid-cols-[minmax(0,1.2fr),minmax(0,1.6fr),8rem,8rem,14rem] xl:items-center xl:gap-4";

export function UserTable({ users, onEdit }: { users: User[]; onEdit: (user: User) => void }) {
  const { user: me } = useSession();
  const remove = useDeleteUser();
  const [toDelete, setToDelete] = useState<User | null>(null);
  // The name in the question stays while the dialog fades out.
  const lastName = useRef("");
  if (toDelete) lastName.current = toDelete.name;
  const copy = ui.confirm.deleteUser;

  return (
    <>
      {remove.isError && (
        <div className="px-4 pb-4 md:px-6">
          <ErrorNotice error={remove.error} action="deleteUser" />
        </div>
      )}
      <div className="border-y bg-card">
        <div
          aria-hidden="true"
          className={`hidden border-b px-6 py-2.5 text-sm font-semibold text-muted-foreground ${COLUMNS}`}
        >
          <span>{ui.users.name}</span>
          <span>{ui.users.email}</span>
          <span>{ui.users.role}</span>
          <span>{ui.users.joined}</span>
        </div>
        <ul aria-label={ui.users.title} className="divide-y">
          {users.map((user) => (
            <li key={user.id} className={`px-4 py-3 md:px-6 xl:py-2 ${COLUMNS}`}>
              <p className="truncate font-semibold">
                {user.name}
                {user.id === me?.id && <span className="font-normal text-muted-foreground"> ({ui.users.you})</span>}
              </p>
              <p className="truncate">{user.email}</p>
              <p className="max-xl:text-sm max-xl:text-muted-foreground">
                {ui.users.roles[user.role]}
                {user.createdAt && <span className="xl:hidden">, {ui.users.joinedOn(formatDate(user.createdAt))}</span>}
              </p>
              <p className="hidden tabular-nums text-muted-foreground xl:block">
                {user.createdAt && formatDate(user.createdAt)}
              </p>
              <div className="mt-2 flex gap-2 xl:mt-0 xl:justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onEdit(user)}
                  aria-label={`${ui.users.edit}: ${user.name}`}
                >
                  {ui.users.editShort}
                </Button>
                {/* Nobody can delete their own account, so there is no button that would only be refused. */}
                {user.id !== me?.id && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setToDelete(user)}
                    aria-label={`${copy.confirm}: ${user.name}`}
                  >
                    {copy.confirm}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle>{copy.title(lastName.current)}</AlertDialogTitle>
            <AlertDialogDescription>{copy.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() =>
                toDelete && remove.mutate(toDelete.id, { onSuccess: () => toast(ui.toast.accountDeleted) })
              }
            >
              {copy.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
