import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/api/error";

/**
 * A text that is saved when its field is left, once per value. Closing the panel with Escape leaves the field too,
 * although browsers send no blur event for a field that disappears.
 */
export function useSavedField(saved: string, send: (value: string) => Promise<unknown>) {
  const [value, setValue] = useState(saved);
  /** What is in the field. */
  const typed = useRef(saved);
  /** What the server has, or has just been asked to save. */
  const sent = useRef(saved);
  const props = useRef({ saved, send, isMounted: false });
  useEffect(() => {
    props.current = { saved, send, isMounted: true };
  });

  // Someone else changed it: show that, unless something is being typed here.
  useEffect(() => {
    if (typed.current.trim() === sent.current) {
      typed.current = saved;
      setValue(saved);
    }
    sent.current = saved;
  }, [saved]);

  const save = useCallback(() => {
    const next = typed.current.trim();
    if (next === sent.current) return;
    sent.current = next;
    props.current.send(next).catch((error: unknown) => {
      // Leaving the field again tries again.
      sent.current = props.current.saved;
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
