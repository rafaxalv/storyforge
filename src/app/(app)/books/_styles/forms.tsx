"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import type { ActionState } from "../action-result";

type FormAction = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * A one-button form (move, remove, settle): posts hidden fields to a server action and shows
 * the action's error beside the button. With `confirm`, the browser asks first.
 */
export function OpButton({
  action,
  hidden,
  label,
  children,
  confirm,
  disabled,
  className = "btn",
}: {
  action: FormAction;
  hidden: Record<string, string>;
  label: string;
  children: ReactNode;
  confirm?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [state, run, pending] = useActionState<ActionState, FormData>(action, {});
  return (
    <form
      action={run}
      className="op-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => run(data));
      }}
    >
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button
        type="submit"
        className={className}
        aria-label={label}
        title={label}
        disabled={disabled || pending}
      >
        {children}
      </button>
      {state.error && (
        <span role="status" className="error small">
          {state.error}
        </span>
      )}
    </form>
  );
}
