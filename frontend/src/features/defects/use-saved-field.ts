import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage, isConflict } from "@/lib/api/error";

/**
 * A text that is saved when its field is left, once per value. Closing the panel with Escape leaves the field too,
 * although browsers send no blur event for a field that disappears. `send` also gets the value the person saw before
 * they changed it.
 */
export function useSavedField(saved: string, send: (value: string, seen: string) => Promise<unknown>) {
  const [value, setValue] = useState(saved);
  /** What is in the field. */
  const typed = useRef(saved);
  /** What the server has, or has just been asked to save. */
  const sent = useRef(saved);
  /** What was in the field before it was changed here. A newer value from the server is not shown while typing. */
  const seen = useRef(saved);
  const props = useRef({ saved, send, isMounted: false });
  useEffect(() => {
    props.current = { saved, send, isMounted: true };
  });

  // Someone else changed it: show that, unless something is being typed here.
  useEffect(() => {
    if (typed.current.trim() === sent.current) {
      typed.current = saved;
      seen.current = saved;
      setValue(saved);
    }
    sent.current = saved;
  }, [saved]);

  const save = useCallback(() => {
    const next = typed.current.trim();
    if (next === sent.current) return;
    sent.current = next;
    const replaced = seen.current;
    seen.current = next;
    props.current.send(next, replaced).catch((error: unknown) => {
      // Leaving the field again tries again.
      sent.current = props.current.saved;
      seen.current = replaced;
      // Except when a colleague changed it: trying again, or closing the panel, would then undo their change.
      if (isConflict(error)) {
        typed.current = seen.current = props.current.saved;
        setValue(props.current.saved);
      }
      // While the panel is open it shows the error itself.
      if (!props.current.isMounted) toast(errorMessage(error, "updateDefect"));
    });
  }, []);

  useEffect(
    () => () => {
      props.current.isMounted = false;
      save();
    },
    [save],
  );

  const change = (next: string) => {
    typed.current = next;
    setValue(next);
  };
  return { value, change, save };
}
