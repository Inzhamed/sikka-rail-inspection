import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { QueryState } from "@/components/query-state";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { useUsers } from "@/features/users/queries";
import { UserDialog } from "@/features/users/user-dialog";
import { UserTable } from "@/features/users/user-table";
import type { User } from "@/lib/api/types";

export default function UsersPage() {
  const users = useUsers();
  // The key changes each time the dialog opens, so it never starts with what was typed before.
  const [dialog, setDialog] = useState<{ open: boolean; user: User | null; key: number }>({
    open: false,
    user: null,
    key: 0,
  });
  const edit = (user: User | null) => setDialog(({ key }) => ({ open: true, user, key: key + 1 }));

  return (
    <>
      <PageHeader
        title={ui.users.title}
        description={ui.users.intro}
        actions={<Button onClick={() => edit(null)}>{ui.users.add}</Button>}
        className="items-center px-4 py-4 md:px-6"
      />
      <QueryState resource={users} action="loadUsers" className="px-4 md:px-6">
        {(items) => <UserTable users={items} onEdit={edit} />}
      </QueryState>
      <UserDialog
        key={dialog.key}
        open={dialog.open}
        user={dialog.user}
        onClose={() => setDialog((current) => ({ ...current, open: false }))}
      />
    </>
  );
}
